import os

# Tests must never depend on a developer's local .env or a real LLM provider.
os.environ.setdefault("ENVIRONMENT", "test")
os.environ["LLM_PROVIDER"] = "none"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.auth import AuthenticatedUser, require_user  # noqa: E402
from app.db import Base, get_session, get_session_factory  # noqa: E402
from app.main import app  # noqa: E402
from app.storage import StorageError, get_storage  # noqa: E402


@pytest.fixture
def client():
    """Unauthenticated client: /api/v1 calls go through real Clerk verification."""
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


@pytest.fixture
def authed_client(client):
    """Client whose requests count as a signed-in Clerk user."""
    app.dependency_overrides[require_user] = lambda: AuthenticatedUser(
        user_id="user_test", session_id="sess_test"
    )
    return client


class FakeStorage:
    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, str]] = {}
        self.fail_put = False
        self.fail_delete = False
        self.fail_get = False

    def put(self, path: str, data: bytes, content_type: str) -> None:
        if self.fail_put:
            raise StorageError("boom")
        assert path not in self.objects  # x-upsert: false semantics
        self.objects[path] = (data, content_type)

    def get(self, path: str) -> bytes:
        if self.fail_get:
            raise StorageError("boom")
        return self.objects[path][0]

    def delete(self, path: str) -> None:
        if self.fail_delete:
            raise StorageError("boom")
        self.objects.pop(path, None)


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)

    def _session():
        with factory() as session:
            yield session

    app.dependency_overrides[get_session] = _session
    # Background extraction opens its own sessions; keep them on SQLite too.
    app.dependency_overrides[get_session_factory] = lambda: factory
    yield factory
    engine.dispose()


@pytest.fixture
def storage():
    fake = FakeStorage()
    app.dependency_overrides[get_storage] = lambda: fake
    return fake
