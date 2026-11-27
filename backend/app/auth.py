"""Clerk session-token verification for API routes.

The browser gets a short-lived session token (an RS256 JWT) from Clerk and sends
it as `Authorization: Bearer <token>`. This module verifies it locally against
Clerk's public JWKS, following Clerk's manual JWT verification guide:
signature, `exp`/`nbf`, issuer, and `azp` (the origin that requested the token).
No Clerk secret key is involved.
"""

import base64
import binascii
import logging
from dataclasses import dataclass
from functools import lru_cache
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import Settings, get_settings

logger = logging.getLogger(__name__)

# Small allowance for clock skew between Clerk and this server.
_LEEWAY_SECONDS = 5


@dataclass(frozen=True)
class ClerkConfig:
    issuer: str
    jwks_url: str
    authorized_parties: tuple[str, ...]


@dataclass(frozen=True)
class AuthenticatedUser:
    user_id: str
    session_id: str | None


class InvalidPublishableKeyError(ValueError):
    pass


def frontend_api_from_publishable_key(publishable_key: str) -> str:
    """Decode Clerk's Frontend API host from a publishable key.

    Keys look like `pk_test_<base64("<host>$")>` or `pk_live_...`.
    """
    prefix, _, encoded = publishable_key.partition("_")
    environment, _, encoded = encoded.partition("_")
    if prefix != "pk" or environment not in ("test", "live") or not encoded:
        raise InvalidPublishableKeyError("expected a key starting with pk_test_ or pk_live_")
    try:
        decoded = base64.b64decode(encoded + "=" * (-len(encoded) % 4)).decode()
    except (binascii.Error, UnicodeDecodeError) as exc:
        raise InvalidPublishableKeyError("key is not valid base64") from exc
    host = decoded.removesuffix("$")
    if not decoded.endswith("$") or not host or "/" in host:
        raise InvalidPublishableKeyError("key does not encode a Clerk host")
    return host


def get_clerk_config(
    settings: Annotated[Settings, Depends(get_settings)],
) -> ClerkConfig:
    if not settings.clerk_publishable_key:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Sign-in isn't configured on the API. Set CLERK_PUBLISHABLE_KEY in backend/.env "
            "to the frontend's NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY and restart the backend.",
        )
    try:
        host = frontend_api_from_publishable_key(settings.clerk_publishable_key)
    except InvalidPublishableKeyError as exc:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            f"CLERK_PUBLISHABLE_KEY in backend/.env is invalid: {exc}.",
        ) from exc
    issuer = f"https://{host}"
    return ClerkConfig(
        issuer=issuer,
        jwks_url=f"{issuer}/.well-known/jwks.json",
        authorized_parties=tuple(settings.authorized_parties),
    )


@lru_cache
def get_jwks_client(jwks_url: str) -> jwt.PyJWKClient:
    # Keys are cached in memory; PyJWKClient refetches when it sees an unknown `kid`.
    return jwt.PyJWKClient(jwks_url, cache_keys=True, lifespan=3600, timeout=5)


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status.HTTP_401_UNAUTHORIZED,
        detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


# auto_error=False so a missing header gets our own 401 message, not FastAPI's 403.
_bearer = HTTPBearer(
    auto_error=False,
    description="Clerk session token, as returned by `getToken()` in the frontend.",
)


def require_user(
    config: Annotated[ClerkConfig, Depends(get_clerk_config)],
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> AuthenticatedUser:
    """FastAPI dependency: the signed-in Clerk user, or 401."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized("Sign in to use the ClearClaim API.")
    token = credentials.credentials

    try:
        signing_key = get_jwks_client(config.jwks_url).get_signing_key_from_jwt(token)
    except jwt.PyJWKClientConnectionError as exc:
        logger.warning("Could not fetch Clerk JWKS from %s", config.jwks_url, exc_info=exc)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "The API can't reach Clerk to check your sign-in. Try again shortly.",
        ) from exc
    except (jwt.PyJWKClientError, jwt.InvalidTokenError) as exc:
        raise _unauthorized("Your sign-in token isn't valid. Sign in again.") from exc

    try:
        claims = jwt.decode(
            token,
            signing_key.key,
            algorithms=["RS256"],
            issuer=config.issuer,
            leeway=_LEEWAY_SECONDS,
            options={"require": ["exp", "nbf", "iat", "iss", "sub"]},
        )
    except jwt.ExpiredSignatureError as exc:
        raise _unauthorized("Your session expired. Sign in again.") from exc
    except jwt.InvalidTokenError as exc:
        raise _unauthorized("Your sign-in token isn't valid. Sign in again.") from exc

    azp = claims.get("azp")
    if azp is not None and azp not in config.authorized_parties:
        raise _unauthorized("This sign-in was issued for a different site.")

    return AuthenticatedUser(user_id=claims["sub"], session_id=claims.get("sid"))
