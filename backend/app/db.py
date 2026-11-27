"""Database engine, session factory, and readiness probe."""

import logging
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from functools import lru_cache

from sqlalchemy import Engine, create_engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings

logger = logging.getLogger(__name__)


class Base(DeclarativeBase):
    pass


class DatabaseNotConfiguredError(RuntimeError):
    pass


@lru_cache
def get_engine() -> Engine:
    # Created lazily so the app (and tests) can start without a reachable database.
    settings = get_settings()
    if not settings.database_url:
        raise DatabaseNotConfiguredError(
            "DATABASE_URL is not set. Add your Supabase session pooler connection "
            "string to backend/.env (see backend/.env.example)."
        )
    return create_engine(
        settings.database_url,
        pool_pre_ping=True,
        pool_size=5,
        max_overflow=5,
        connect_args=settings.database_connect_args(),
    )


SessionFactory = Callable[[], Session]


def get_session_factory() -> SessionFactory:
    """For work that outlives the request (background extraction): open your own session."""
    return sessionmaker(bind=get_engine(), expire_on_commit=False)


def get_session() -> Iterator[Session]:
    session = get_session_factory()()
    try:
        yield session
    finally:
        session.close()


@dataclass(frozen=True)
class DatabaseStatus:
    reachable: bool
    pgvector_enabled: bool
    migrations_applied: bool
    detail: str | None = None


def check_database() -> DatabaseStatus:
    """Verify connectivity, the pgvector extension, and that migrations have run."""
    try:
        engine = get_engine()
    except DatabaseNotConfiguredError:
        return DatabaseStatus(False, False, False, detail="DATABASE_URL is not set")

    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            pgvector = conn.execute(
                text("SELECT 1 FROM pg_extension WHERE extname = 'vector'")
            ).first()
            migrated = conn.execute(text("SELECT to_regclass('public.alembic_version')")).scalar()
            revision = (
                conn.execute(text("SELECT version_num FROM alembic_version")).scalar()
                if migrated
                else None
            )
    except SQLAlchemyError as exc:
        # Logged server-side only; psycopg errors never include the password.
        logger.warning("Database readiness check failed: %s", exc.__class__.__name__, exc_info=exc)
        return DatabaseStatus(False, False, False, detail=type(exc).__name__)

    return DatabaseStatus(
        reachable=True,
        pgvector_enabled=pgvector is not None,
        migrations_applied=revision is not None,
        detail=None if revision else "run `alembic upgrade head`",
    )
