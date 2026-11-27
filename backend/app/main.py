from fastapi import APIRouter, Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.auth import require_user
from app.config import get_settings
from app.routers import claims, health


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        description=(
            "ClearClaim: AI-assisted health-insurance claims review (demo). "
            "All claim data served by this API is synthetic."
        ),
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET"],
        allow_headers=["Authorization", "Content-Type"],
    )

    app.include_router(health.router)

    # Every /api/v1 route requires a signed-in Clerk user. /health stays public.
    v1 = APIRouter(
        prefix="/api/v1",
        dependencies=[Depends(require_user)],
        responses={
            401: {"description": "Missing, invalid, or expired Clerk session token"},
            503: {"description": "Sign-in not configured on the API, or Clerk unreachable"},
        },
    )
    v1.include_router(claims.router)
    app.include_router(v1)
    return app


app = create_app()
