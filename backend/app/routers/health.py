from collections.abc import Callable
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status

from app.config import LLMSettings, Settings, get_llm_settings, get_settings
from app.db import DatabaseStatus, check_database
from app.schemas import HealthResponse, ReadinessResponse

router = APIRouter(tags=["health"])


def get_database_checker() -> Callable[[], DatabaseStatus]:
    """Dependency seam so tests can substitute the database probe."""
    return check_database


@router.get("/health", response_model=HealthResponse, summary="Liveness check")
def health(
    settings: Annotated[Settings, Depends(get_settings)],
    llm: Annotated[LLMSettings, Depends(get_llm_settings)],
) -> HealthResponse:
    """Returns 200 whenever the API process is up. Does not touch the database."""
    return HealthResponse(
        service=settings.app_name,
        environment=settings.environment,
        llm_configured=llm.is_configured,
    )


@router.get(
    "/health/ready",
    response_model=ReadinessResponse,
    summary="Readiness check (database, pgvector, migrations)",
    responses={503: {"model": ReadinessResponse, "description": "Dependencies not ready"}},
)
def readiness(
    response: Response,
    checker: Annotated[Callable[[], DatabaseStatus], Depends(get_database_checker)],
) -> ReadinessResponse:
    db = checker()
    ready = db.reachable and db.pgvector_enabled and db.migrations_applied
    if not ready:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return ReadinessResponse(
        status="ready" if ready else "not_ready",
        database=db.reachable,
        pgvector=db.pgvector_enabled,
        migrations=db.migrations_applied,
        detail=db.detail,
    )
