import pytest

from app.db import DatabaseStatus
from app.main import app
from app.routers.health import get_database_checker


def _override_db(db_status: DatabaseStatus) -> None:
    app.dependency_overrides[get_database_checker] = lambda: lambda: db_status


def test_health_is_ok_without_database(client):
    response = client.get("/health")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["service"] == "ClearClaim API"
    assert body["llm_configured"] is False


def test_readiness_ready_when_all_dependencies_ok(client):
    _override_db(DatabaseStatus(reachable=True, pgvector_enabled=True, migrations_applied=True))

    response = client.get("/health/ready")

    assert response.status_code == 200
    assert response.json() == {
        "status": "ready",
        "database": True,
        "pgvector": True,
        "migrations": True,
        "detail": None,
    }


@pytest.mark.parametrize(
    ("db_status", "expected"),
    [
        (
            DatabaseStatus(False, False, False, detail="OperationalError"),
            {"database": False, "pgvector": False, "migrations": False},
        ),
        (
            DatabaseStatus(True, False, True),
            {"database": True, "pgvector": False, "migrations": True},
        ),
        (
            DatabaseStatus(True, True, False, detail="run `alembic upgrade head`"),
            {"database": True, "pgvector": True, "migrations": False},
        ),
    ],
)
def test_readiness_returns_503_when_a_dependency_is_missing(client, db_status, expected):
    _override_db(db_status)

    response = client.get("/health/ready")

    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "not_ready"
    assert {k: body[k] for k in expected} == expected
    assert body["detail"] == db_status.detail


def test_readiness_reports_unreachable_database(client, monkeypatch):
    """Exercise the real probe against a closed port: must fail cleanly, not crash."""
    from app import config, db

    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://u:p@127.0.0.1:1/none")
    monkeypatch.setenv("DATABASE_SSLMODE", "disable")
    config.get_settings.cache_clear()
    db.get_engine.cache_clear()
    try:
        response = client.get("/health/ready")
    finally:
        config.get_settings.cache_clear()
        db.get_engine.cache_clear()

    assert response.status_code == 503
    assert response.json()["database"] is False
