"""Clerk session-token verification, exercised with real RS256 tokens.

A throwaway RSA key stands in for Clerk's signing key; the JWKS client is
replaced so no network call to Clerk is made.
"""

import base64
import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa

from app import auth
from app.config import Settings, get_settings
from app.main import app

HOST = "example-app-12.clerk.accounts.dev"
ISSUER = f"https://{HOST}"
PUBLISHABLE_KEY = "pk_test_" + base64.b64encode(f"{HOST}$".encode()).decode().rstrip("=")
ORIGIN = "http://localhost:3000"
URL = "/api/v1/claims/demo"

_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
_OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


class _FakeJwksClient:
    class _SigningKey:
        key = _KEY.public_key()

    def get_signing_key_from_jwt(self, token: str):
        jwt.get_unverified_header(token)  # malformed tokens fail here, like the real client
        return self._SigningKey()


def _token(key=_KEY, **overrides) -> str:
    now = int(time.time())
    claims = {
        "iss": ISSUER,
        "sub": "user_2abc",
        "sid": "sess_2abc",
        "azp": ORIGIN,
        "iat": now,
        "nbf": now - 5,
        "exp": now + 60,
        **overrides,
    }
    claims = {k: v for k, v in claims.items() if v is not None}
    return jwt.encode(claims, key, algorithm="RS256", headers={"kid": "ins_test"})


@pytest.fixture
def clerk(monkeypatch):
    settings = Settings(_env_file=None, clerk_publishable_key=PUBLISHABLE_KEY)
    app.dependency_overrides[get_settings] = lambda: settings
    monkeypatch.setattr(auth, "get_jwks_client", lambda url: _FakeJwksClient())
    yield
    app.dependency_overrides.pop(get_settings, None)


def _get(client, token: str | None):
    headers = {"Authorization": f"Bearer {token}"} if token else {}
    return client.get(URL, headers=headers)


def test_publishable_key_decodes_to_frontend_api_host():
    assert auth.frontend_api_from_publishable_key(PUBLISHABLE_KEY) == HOST
    live = "pk_live_" + base64.b64encode(b"clerk.example.com$").decode()
    assert auth.frontend_api_from_publishable_key(live) == "clerk.example.com"


@pytest.mark.parametrize("bad", ["sk_test_abc", "pk_test_", "pk_test_!!!", "pk_test_" + "aGVsbG8="])
def test_malformed_publishable_keys_are_rejected(bad):
    with pytest.raises(auth.InvalidPublishableKeyError):
        auth.frontend_api_from_publishable_key(bad)


def test_valid_token_is_accepted(client, clerk):
    response = _get(client, _token())

    assert response.status_code == 200
    assert response.json()["total"] == 8


def test_missing_token_is_401(client, clerk):
    response = _get(client, None)

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"


@pytest.mark.parametrize(
    ("token", "detail"),
    [
        (lambda: "not-a-jwt", "isn't valid"),
        (lambda: _token(key=_OTHER_KEY), "isn't valid"),
        (lambda: _token(exp=int(time.time()) - 60), "expired"),
        (lambda: _token(iss="https://evil.example.com"), "isn't valid"),
        (lambda: _token(azp="https://evil.example.com"), "different site"),
        (lambda: _token(sub=None), "isn't valid"),
    ],
    ids=["malformed", "wrong-signature", "expired", "wrong-issuer", "wrong-azp", "no-subject"],
)
def test_bad_tokens_are_401(client, clerk, token, detail):
    response = _get(client, token())

    assert response.status_code == 401
    assert detail in response.json()["detail"]


def test_api_without_clerk_config_is_503(client):
    app.dependency_overrides[get_settings] = lambda: Settings(
        _env_file=None, clerk_publishable_key=None
    )

    response = _get(client, _token())

    assert response.status_code == 503
    assert "CLERK_PUBLISHABLE_KEY" in response.json()["detail"]


def test_health_stays_public(client):
    assert client.get("/health").status_code == 200
