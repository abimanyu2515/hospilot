import os

# Tests must never depend on a developer's local .env or a real LLM provider.
os.environ.setdefault("ENVIRONMENT", "test")
os.environ["LLM_PROVIDER"] = "none"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.auth import AuthenticatedUser, require_user  # noqa: E402
from app.main import app  # noqa: E402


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
