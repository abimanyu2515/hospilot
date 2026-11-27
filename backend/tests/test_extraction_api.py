"""Extraction through the API: upload -> background read -> results -> reviews."""

import pytest
from sqlalchemy import select

from app.extraction.demo_pdf import write_pdf
from app.extraction.llm import LLMAvailability, LLMError, LLMField, get_llm
from app.main import app
from app.models import DocumentExtraction, ExtractedField

CLAIM = "DEMO-0001"
DOCS = f"/api/v1/claims/{CLAIM}/documents"
EXTRACTIONS = f"/api/v1/claims/{CLAIM}/extractions"

BILL = write_pdf(
    [
        [
            "Provider: Example Family Clinic",
            "Claim number: DEMO-0001",
            "Member reference: SYN-MBR-1001",
            "Date of service: 09/14/2026",
            "Diagnosis codes: J06.9",
            "Total billed: $145.00",
        ]
    ]
)


class FakeLLM:
    model = "fake-model"

    def __init__(self, fields=None, error: str | None = None):
        self.fields = fields if fields is not None else []
        self.error = error
        self.calls = 0

    def extract(self, kind, pages, specs):
        self.calls += 1
        if self.error:
            raise LLMError(self.error)
        return self.fields


def agreeing_llm() -> FakeLLM:
    return FakeLLM(
        [
            LLMField(
                key="claim_number", value="DEMO-0001", page=1, quote="Claim number: DEMO-0001"
            ),  # noqa: E501
            LLMField(
                key="service_date", value="2026-09-14", page=1, quote="Date of service: 09/14/2026"
            ),  # noqa: E501
            LLMField(key="billed_total", value="145.00", page=1, quote="Total billed: $145.00"),
            LLMField(key="statement_date", value=None, page=None, quote=None),
        ]
    )


@pytest.fixture
def use_llm():
    def _use(llm):
        app.dependency_overrides[get_llm] = lambda: LLMAvailability(llm)
        return llm

    return _use


@pytest.fixture
def api(authed_client, db, storage):
    return authed_client


def upload(client, data=BILL, name="bill.pdf", kind="bill", content_type="application/pdf"):
    response = client.post(DOCS, files={"file": (name, data, content_type)}, data={"kind": kind})
    assert response.status_code == 201, response.text
    return response.json()


def extraction_for(client, document_id):
    body = client.get(EXTRACTIONS).json()
    return next(e for e in body["extractions"] if e["document_id"] == document_id)


def field(extraction, key):
    return next(f for f in extraction["fields"] if f["field_key"] == key)


def test_upload_reads_the_document_and_returns_fields(api, use_llm):
    use_llm(agreeing_llm())
    doc = upload(api)

    ext = extraction_for(api, doc["id"])

    assert ext["status"] == "done"
    assert ext["original_filename"] == "bill.pdf" and ext["kind"] == "bill"
    assert ext["page_count"] == 1 and ext["model"] == "fake-model"
    claim = field(ext, "claim_number")
    assert claim["value"] == "DEMO-0001" and claim["state"] == "extracted"
    assert claim["confidence"] == 0.95 and claim["page"] == 1
    assert claim["snippet"] == "Claim number: DEMO-0001"
    # Found only by the rules: uncertain, never presented as settled.
    assert field(ext, "provider_name")["state"] == "uncertain"
    # Not in the document: flagged, not guessed.
    statement = field(ext, "statement_date")
    assert statement["state"] == "not_found" and statement["value"] is None


def test_without_an_llm_extraction_is_not_configured(api):
    # conftest forces LLM_PROVIDER=none.
    doc = upload(api)

    ext = extraction_for(api, doc["id"])

    assert ext["status"] == "not_configured"
    assert "LLM_PROVIDER" in ext["detail"]
    assert ext["fields"] == []


def test_images_are_unreadable_without_calling_the_llm(api, use_llm):
    llm = use_llm(agreeing_llm())
    png = b"\x89PNG\r\n\x1a\n" + b"0" * 32
    doc = upload(api, png, "photo.png", content_type="image/png")

    ext = extraction_for(api, doc["id"])

    assert ext["status"] == "unreadable" and "image" in ext["detail"]
    assert llm.calls == 0


def test_provider_errors_are_recorded_as_failed(api, use_llm):
    use_llm(FakeLLM(error="The AI provider's free-tier limit was reached."))
    doc = upload(api)

    ext = extraction_for(api, doc["id"])

    assert ext["status"] == "failed"
    assert ext["detail"] == "The AI provider's free-tier limit was reached."


def test_unexpected_errors_are_recorded_as_failed(api, use_llm):
    class Broken(FakeLLM):
        def extract(self, *args):
            raise RuntimeError("bug")

    use_llm(Broken())
    doc = upload(api)

    assert extraction_for(api, doc["id"])["status"] == "failed"


def test_documents_from_before_extraction_show_not_started(api, db):
    doc = upload(api)
    with db() as session:
        session.query(DocumentExtraction).delete()
        session.commit()

    ext = extraction_for(api, doc["id"])

    assert ext["status"] == "not_started" and ext["fields"] == []


def test_list_only_includes_this_claims_documents(api, use_llm):
    use_llm(agreeing_llm())
    upload(api)
    api.post(
        "/api/v1/claims/DEMO-0002/documents",
        files={"file": ("other.pdf", BILL, "application/pdf")},
        data={"kind": "bill"},
    )

    assert api.get(EXTRACTIONS).json()["total"] == 1


def test_rerun_reads_the_stored_file_again(api, use_llm):
    doc = upload(api)  # not configured the first time
    use_llm(agreeing_llm())

    response = api.post(f"{DOCS}/{doc['id']}/extraction")

    assert response.status_code == 202
    assert response.json()["status"] == "queued"
    assert extraction_for(api, doc["id"])["status"] == "done"


def test_rerun_asks_before_replacing_reviewed_fields(api, use_llm):
    use_llm(agreeing_llm())
    doc = upload(api)
    target = field(extraction_for(api, doc["id"]), "claim_number")
    api.patch(f"/api/v1/claims/{CLAIM}/extracted-fields/{target['id']}", json={"action": "confirm"})

    refused = api.post(f"{DOCS}/{doc['id']}/extraction")
    forced = api.post(f"{DOCS}/{doc['id']}/extraction?force=true")

    assert refused.status_code == 409
    assert "replaces 1 reviewed field" in refused.json()["detail"]
    assert forced.status_code == 202
    assert field(extraction_for(api, doc["id"]), "claim_number")["review"] is None


def test_rerun_storage_failure_is_502(api, storage):
    doc = upload(api)
    storage.fail_get = True

    response = api.post(f"{DOCS}/{doc['id']}/extraction")

    assert response.status_code == 502
    assert isinstance(response.json()["detail"], str)


def test_rerun_unknown_document_is_404(api):
    response = api.post(f"{DOCS}/00000000-0000-0000-0000-000000000000/extraction")

    assert response.status_code == 404


def review(client, field_id, claim=CLAIM, **body):
    return client.patch(f"/api/v1/claims/{claim}/extracted-fields/{field_id}", json=body)


def test_correct_keeps_the_original_value(api, use_llm):
    use_llm(agreeing_llm())
    doc = upload(api)
    target = field(extraction_for(api, doc["id"]), "billed_total")

    response = review(api, target["id"], action="correct", value="  150.00 ", note="Per bill p. 2")

    body = response.json()
    assert response.status_code == 200
    assert body["review"] == "corrected" and body["corrected_value"] == "150.00"
    assert body["value"] == "145.00"
    assert body["review_note"] == "Per bill p. 2"
    assert body["reviewed_by"] == "user_test" and body["reviewed_at"]
    assert field(extraction_for(api, doc["id"]), "billed_total")["corrected_value"] == "150.00"


@pytest.mark.parametrize("action", ["confirm", "mark_uncertain"])
def test_confirm_and_mark_uncertain(api, use_llm, action):
    use_llm(agreeing_llm())
    doc = upload(api)
    target = field(extraction_for(api, doc["id"]), "service_date")

    body = review(api, target["id"], action=action, note="checked").json()

    assert body["review"] == {"confirm": "confirmed", "mark_uncertain": "marked_uncertain"}[action]
    assert body["corrected_value"] is None


def test_clear_removes_the_review(api, use_llm):
    use_llm(agreeing_llm())
    doc = upload(api)
    target = field(extraction_for(api, doc["id"]), "service_date")
    review(api, target["id"], action="correct", value="2026-09-15")

    body = review(api, target["id"], action="clear").json()

    assert body["review"] is None and body["corrected_value"] is None
    assert body["reviewed_by"] is None


@pytest.mark.parametrize(
    ("body", "message"),
    [
        ({"action": "correct", "value": "  "}, "Enter the corrected value"),
        ({"action": "correct", "value": "x" * 501}, "under 500"),
        ({"action": "confirm", "note": "x" * 501}, "under 500"),
        ({"action": "approve"}, "Choose correct"),
    ],
)
def test_review_validation_has_readable_messages(api, use_llm, body, message):
    use_llm(agreeing_llm())
    doc = upload(api)
    target = field(extraction_for(api, doc["id"]), "service_date")

    response = review(api, target["id"], **body)

    assert response.status_code == 422
    assert message in response.json()["detail"]


def test_review_on_another_claim_is_404(api, use_llm):
    use_llm(agreeing_llm())
    doc = upload(api)
    target = field(extraction_for(api, doc["id"]), "service_date")

    assert review(api, target["id"], claim="DEMO-0002", action="confirm").status_code == 404


def test_deleting_a_document_removes_its_extraction(api, use_llm, db):
    use_llm(agreeing_llm())
    doc = upload(api)

    assert api.delete(f"{DOCS}/{doc['id']}").status_code == 204
    with db() as session:
        assert session.scalars(select(DocumentExtraction)).all() == []
        assert session.scalars(select(ExtractedField)).all() == []


def test_requires_sign_in(client):
    assert client.get(EXTRACTIONS).status_code in (401, 503)
    assert client.patch(
        f"/api/v1/claims/{CLAIM}/extracted-fields/00000000-0000-0000-0000-000000000000",
        json={"action": "confirm"},
    ).status_code in (401, 503)
