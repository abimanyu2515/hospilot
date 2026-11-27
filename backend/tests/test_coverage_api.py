"""Coverage checks through the API: results, routing, and reviewer acknowledgements."""

import pytest

from app.extraction.demo_pdf import write_pdf
from app.extraction.llm import LLMAvailability, LLMField, get_llm
from app.main import app
from app.routers.claims import DEMO_CLAIMS

CLAIM = "DEMO-0002"
CHECKS = f"/api/v1/claims/{CLAIM}/coverage-checks"

AMBIGUOUS_BILL = write_pdf(
    [
        [
            "Provider: Sample Imaging Center",
            "Claim number: DEMO-0002",
            "Member reference: SYN-MBR-1002",
            "Date of service: 09/22/2026",
            "Procedure codes: 72148",
            "Service date: 09/23/2026 (see technologist note)",
        ]
    ]
)


class FakeLLM:
    model = "fake-model"

    def extract(self, kind, pages, specs):
        return [
            LLMField(key="service_date", value="2026-09-22", page=1,
                     quote="Date of service: 09/22/2026"),
            LLMField(key="procedure_codes", value="72148", page=1,
                     quote="Procedure codes: 72148"),
            LLMField(key="provider_name", value="Sample Imaging Center", page=1,
                     quote="Provider: Sample Imaging Center"),
        ]  # fmt: skip


@pytest.fixture
def api(authed_client, db, storage):
    app.dependency_overrides[get_llm] = lambda: LLMAvailability(FakeLLM())
    return authed_client


def upload(client, claim=CLAIM, data=AMBIGUOUS_BILL):
    response = client.post(
        f"/api/v1/claims/{claim}/documents",
        files={"file": ("bill.pdf", data, "application/pdf")},
        data={"kind": "bill"},
    )
    assert response.status_code == 201, response.text
    return response.json()


def by_rule(body, rule_id):
    return next(c for c in body["checks"] if c["rule_id"] == rule_id)


def test_requires_sign_in(client, db):
    assert client.get(CHECKS).status_code == 401


def test_unknown_claim_is_404(api):
    response = api.get("/api/v1/claims/DEMO-9999/coverage-checks")

    assert response.status_code == 404 and "DEMO-9999" in response.json()["detail"]


@pytest.mark.parametrize("claim", [c.claim_number for c in DEMO_CLAIMS])
def test_every_demo_claim_gets_explainable_checks(api, claim):
    body = api.get(f"/api/v1/claims/{claim}/coverage-checks").json()

    assert body["policy"]["number"] == "CC-DEMO-2026"
    assert body["total"] == len(body["checks"]) == 8
    assert "don't decide coverage" in body["notice"]
    for check in body["checks"]:
        assert check["clause"]["quote"] and check["clause"]["section"]
        assert check["explanation"]
        assert check["evidence"]
        assert check["routing"] in ("needs_review", "none")
    assert body["needs_review"] == sum(c["routing"] == "needs_review" for c in body["checks"])


def test_expected_findings_on_the_demo_claims(api):
    def outcome(claim, rule):
        body = api.get(f"/api/v1/claims/{claim}/coverage-checks").json()
        return by_rule(body, rule)["outcome"]

    assert outcome("DEMO-0002", "advanced-imaging-sub-limit") == "potential_issue"
    assert outcome("DEMO-0005", "skin-lesion-exclusion") == "needs_information"
    assert outcome("DEMO-0006", "general-waiting-period") == "potential_issue"
    assert outcome("DEMO-0007", "provider-network") == "potential_issue"
    assert outcome("DEMO-0008", "joint-surgery-waiting-period") == "potential_issue"


def test_uploaded_ambiguous_bill_is_flagged_not_guessed(api):
    upload(api)

    body = api.get(CHECKS).json()
    period = by_rule(body, "coverage-period")
    date = next(f for f in period["evidence"] if f["key"] == "service_date")
    limit = by_rule(body, "advanced-imaging-sub-limit")
    total = next(f for f in limit["evidence"] if f["key"] == "billed_total")

    # Two service dates in the document: the reading is uncertain and a reviewer is asked.
    assert date["status"] == "uncertain"
    assert period["routing"] == "needs_review"
    assert any("more than one value" in u for u in period["uncertainty"])
    doc = next(c for c in date["candidates"] if c["source"] == "document")
    assert doc["filename"] == "bill.pdf" and doc["page"] == 1 and doc["snippet"]
    # No total in the document: the as-filed amount is used and marked unconfirmed.
    assert total["status"] == "unconfirmed"
    assert limit["outcome"] == "potential_issue" and limit["routing"] == "needs_review"


def test_review_acknowledges_a_check_without_changing_it(api):
    first = api.get(CHECKS).json()
    before = by_rule(first, "advanced-imaging-sub-limit")

    response = api.put(
        f"{CHECKS}/advanced-imaging-sub-limit/review",
        json={"note": "  Checked the imaging invoice;  amount matches the claim.  "},
    )

    assert response.status_code == 200, response.text
    check = response.json()
    assert check["outcome"] == before["outcome"] == "potential_issue"
    assert check["routing"] == "reviewed"
    assert check["review"]["note"] == "Checked the imaging invoice; amount matches the claim."
    assert check["review"]["reviewed_by"] == "user_test" and not check["review"]["stale"]
    body = api.get(CHECKS).json()
    assert by_rule(body, "advanced-imaging-sub-limit")["routing"] == "reviewed"
    assert body["needs_review"] == first["needs_review"] - 1


def test_review_goes_stale_when_the_evidence_changes(api):
    api.put(f"{CHECKS}/coverage-period/review", json={"note": "Date checked."})
    assert by_rule(api.get(CHECKS).json(), "coverage-period")["routing"] == "reviewed"

    upload(api)

    check = by_rule(api.get(CHECKS).json(), "coverage-period")
    assert check["review"]["stale"] is True
    assert check["routing"] == "needs_review"


def test_saving_again_refreshes_a_stale_review(api):
    api.put(f"{CHECKS}/coverage-period/review", json={"note": "Date checked."})
    upload(api)

    again = api.put(f"{CHECKS}/coverage-period/review", json={"note": "Checked the new bill."})

    assert again.json()["review"]["stale"] is False


def test_review_needs_a_note(api):
    for body in ({}, {"note": "   "}):
        response = api.put(f"{CHECKS}/coverage-period/review", json=body)
        assert response.status_code == 422
        assert response.json()["detail"] == "Add a note saying what you checked, then save."


def test_review_note_length_is_limited(api):
    response = api.put(f"{CHECKS}/coverage-period/review", json={"note": "x" * 501})

    assert response.status_code == 422 and "500 characters" in response.json()["detail"]


def test_unknown_check_is_404(api):
    put = api.put(f"{CHECKS}/no-such-rule/review", json={"note": "Checked."})
    delete = api.delete(f"{CHECKS}/no-such-rule/review")

    assert put.status_code == delete.status_code == 404
    assert put.json()["detail"] == "That check isn't on this claim."


def test_clearing_a_review_routes_the_check_again(api):
    api.put(f"{CHECKS}/advanced-imaging-sub-limit/review", json={"note": "Checked."})

    response = api.delete(f"{CHECKS}/advanced-imaging-sub-limit/review")

    assert response.status_code == 204
    check = by_rule(api.get(CHECKS).json(), "advanced-imaging-sub-limit")
    assert check["review"] is None and check["routing"] == "needs_review"


def test_reviews_are_per_claim(api):
    api.put(f"{CHECKS}/coverage-period/review", json={"note": "Checked."})

    other = api.get("/api/v1/claims/DEMO-0001/coverage-checks").json()

    assert by_rule(other, "coverage-period")["review"] is None


def test_unread_uploads_are_named_in_the_notes(api):
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 32
    api.post(
        f"{CHECKS.rsplit('/', 1)[0]}/documents",
        files={"file": ("photo.png", png, "image/png")},
        data={"kind": "bill"},
    )

    notes = api.get(CHECKS).json()["notes"]

    assert len(notes) == 1 and "photo.png" in notes[0]
