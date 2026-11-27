import pytest

from app import config, db
from app.config import Settings


def _settings(**overrides) -> Settings:
    # _env_file=None: never read the developer's real backend/.env in tests.
    return Settings(_env_file=None, **overrides)


@pytest.mark.parametrize(
    "raw",
    [
        "postgresql://postgres.ref:pw@aws-0-region.pooler.supabase.com:5432/postgres",
        "postgres://postgres.ref:pw@aws-0-region.pooler.supabase.com:5432/postgres",
        "postgresql+psycopg://postgres.ref:pw@aws-0-region.pooler.supabase.com:5432/postgres",
    ],
)
def test_supabase_dashboard_url_uses_psycopg_driver(raw):
    settings = _settings(database_url=raw)

    assert settings.database_url == (
        "postgresql+psycopg://postgres.ref:pw@aws-0-region.pooler.supabase.com:5432/postgres"
    )


def test_blank_database_url_is_treated_as_unset():
    assert _settings(database_url="  ").database_url is None


def test_connect_args_require_ssl_and_disable_prepared_statements():
    args = _settings().database_connect_args()

    assert args["sslmode"] == "require"
    assert args["prepare_threshold"] is None
    assert "sslrootcert" not in args


def test_verify_full_passes_root_cert():
    args = _settings(
        database_sslmode="verify-full", database_sslrootcert="/certs/supabase.crt"
    ).database_connect_args()

    assert args["sslmode"] == "verify-full"
    assert args["sslrootcert"] == "/certs/supabase.crt"


def test_readiness_reports_missing_database_url(client, monkeypatch):
    monkeypatch.setattr(db, "get_settings", lambda: _settings(database_url=None))
    db.get_engine.cache_clear()
    try:
        response = client.get("/health/ready")
    finally:
        db.get_engine.cache_clear()
        config.get_settings.cache_clear()

    assert response.status_code == 503
    assert response.json()["detail"] == "DATABASE_URL is not set"
