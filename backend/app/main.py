from fastapi import APIRouter, Depends, FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.auth import require_user
from app.config import get_settings
from app.db import DatabaseNotConfiguredError
from app.routers import (
    chat,
    claims,
    coverage,
    decisions,
    documents,
    extraction,
    health,
    transactions,
)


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
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.exception_handler(DatabaseNotConfiguredError)
    async def _database_not_configured(_: Request, exc: DatabaseNotConfiguredError):
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, content={"detail": str(exc)}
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
    v1.include_router(chat.router)
    v1.include_router(decisions.router)
    v1.include_router(documents.router)
    v1.include_router(extraction.router)
    v1.include_router(coverage.router)
    v1.include_router(transactions.router)
    app.include_router(v1)
    return app


app = create_app()
