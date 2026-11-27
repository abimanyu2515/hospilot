from decimal import Decimal

from app.schemas import DemoClaimsResponse


def test_demo_claims_matches_schema(authed_client):
    response = authed_client.get("/api/v1/claims/demo")

    assert response.status_code == 200
    parsed = DemoClaimsResponse.model_validate(response.json())
    assert parsed.is_demo_data is True
    assert parsed.total == len(parsed.claims) == 8
    assert len({c.claim_number for c in parsed.claims}) == 8
    assert {c.status for c in parsed.claims} == {
        "received",
        "in_review",
        "needs_info",
        "approved",
        "denied",
    }


def test_demo_claims_are_all_synthetic(authed_client):
    body = authed_client.get("/api/v1/claims/demo").json()

    assert "synthetic" in body["notice"].lower()
    for claim in body["claims"]:
        assert claim["is_synthetic"] is True
        assert claim["claim_number"].startswith("DEMO-")
        assert claim["member_reference"].startswith("SYN-")


def test_demo_claims_amounts_are_exact_decimals(authed_client):
    claims = authed_client.get("/api/v1/claims/demo").json()["claims"]

    assert [Decimal(c["billed_amount"]) for c in claims[:3]] == [
        Decimal("145.00"),
        Decimal("1280.00"),
        Decimal("210.50"),
    ]
    assert all(Decimal(c["billed_amount"]) >= 0 for c in claims)


def test_api_is_documented(client):
    paths = client.get("/openapi.json").json()["paths"]

    assert {"/health", "/health/ready", "/api/v1/claims/demo"} <= paths.keys()
