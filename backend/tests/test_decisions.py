"""Reviewer decisions through the API: creating and listing."""

import pytest

from app.routers.claims import DEMO_CLAIMS

CLAIM = "DEMO-0002"
DECISIONS = "/api/v1/decisions"


@pytest.fixture
def api(authed_client, db):
    return authed_client


def test_requires_sign_in(client, db):
    response = client.post(
        DECISIONS,
        json={"claim_number": CLAIM, "action": "reject", "rationale": "x" * 25},
    )
    assert response.status_code == 401


def test_unknown_claim_is_404(api):
    response = api.post(
        DECISIONS,
        json={"claim_number": "DEMO-9999", "action": "reject", "rationale": "x" * 25},
    )
    assert response.status_code == 404 and "DEMO-9999" in response.json()["detail"]


@pytest.mark.parametrize("action", ["approve", "request_info", "reject"])
def test_create_decision(api, action):
    rationale = "The evidence supports this decision."
    response = api.post(
        DECISIONS,
        json={"claim_number": CLAIM, "action": action, "rationale": rationale},
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["claim_number"] == CLAIM
    assert body["action"] == action
    assert body["rationale"] == rationale
    assert body["reviewer"] == "user_test"
    assert body["origin"] == "local"
    assert body["at"]
    assert "id" in body


def test_list_decisions_newest_first(api):
    for i in range(2):
        api.post(
            DECISIONS,
            json={"claim_number": CLAIM, "action": "reject", "rationale": f"rationale {i} " * 10},
        )
    body = api.get(DECISIONS + f"?claim_number={CLAIM}").json()
    assert len(body) == 2
    assert body[0]["action"] == "reject"
    assert body[0]["at"] >= body[1]["at"]
    # Decisions on another claim are not returned.
    assert all(d["claim_number"] == CLAIM for d in body)


def test_empty_rationale_is_422(api):
    response = api.post(
        DECISIONS, json={"claim_number": CLAIM, "action": "reject", "rationale": "   "}
    )
    assert response.status_code == 422


def test_too_long_rationale_is_422(api):
    response = api.post(
        DECISIONS,
        json={
            "claim_number": CLAIM,
            "action": "reject",
            "rationale": "x" * 1001,
        },
    )
    assert response.status_code == 422


def test_invalid_action_is_422(api):
    response = api.post(
        DECISIONS,
        json={"claim_number": CLAIM, "action": "approve_it", "rationale": "x" * 25},
    )
    assert response.status_code == 422


@pytest.mark.parametrize("claim", [c.claim_number for c in DEMO_CLAIMS])
def test_create_decision_on_every_demo_claim(api, claim):
    response = api.post(
        DECISIONS,
        json={
            "claim_number": claim,
            "action": "request_info",
            "rationale": "Need the discharge summary before I can decide. " * 2,
        },
    )
    assert response.status_code == 201, response.text
    assert response.json()["claim_number"] == claim
