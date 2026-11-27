"""Evidence resolution: every source is kept, conflicts and gaps are never guessed away."""

import uuid
from datetime import UTC, datetime
from decimal import Decimal

import pytest

from app.coverage.evidence import gather_evidence
from app.coverage.policy import load_policy
from app.models import ClaimDocument, DocumentExtraction, ExtractedField
from app.routers.claims import DEMO_CLAIMS

CLAIM = next(c for c in DEMO_CLAIMS if c.claim_number == "DEMO-0001")


@pytest.fixture
def add_document(db):
    """Store a document with a finished (or other status) extraction and its fields."""

    def _add(kind="bill", fields=(), status="done", name="bill.pdf", claim="DEMO-0001"):
        with db() as session:
            document = ClaimDocument(
                id=uuid.uuid4(),
                claim_number=claim,
                kind=kind,
                original_filename=name,
                content_type="application/pdf",
                size_bytes=100,
                storage_path=f"{claim}/{uuid.uuid4()}.pdf",
                uploaded_by="user_test",
            )
            extraction = DocumentExtraction(
                id=uuid.uuid4(),
                document_id=document.id,
                claim_number=claim,
                status=status,
                started_at=datetime.now(UTC),
            )
            session.add_all([document, extraction])
            session.flush()
            for i, f in enumerate(fields):
                session.add(
                    ExtractedField(
                        id=uuid.uuid4(),
                        extraction_id=extraction.id,
                        document_id=document.id,
                        claim_number=claim,
                        field_key=f["key"],
                        position=f.get("position", i),
                        label=f["key"],
                        value=f.get("value"),
                        page=f.get("page", 1),
                        snippet=f.get("snippet", f"{f['key']}: {f.get('value')}"),
                        confidence=Decimal(str(f.get("confidence", 0.95))),
                        state=f.get("state", "extracted"),
                        reason=f.get("reason"),
                        review=f.get("review"),
                        corrected_value=f.get("corrected_value"),
                        review_note=f.get("review_note"),
                    )
                )
            session.commit()
            return document.id

    return _add


def facts(db, claim=CLAIM):
    with db() as session:
        return gather_evidence(session, claim, load_policy())


def test_without_uploads_the_claim_form_is_unconfirmed(db):
    ev = facts(db)

    date = ev.facts["service_date"]
    assert date.status == "unconfirmed" and date.value == "2026-09-14"
    assert "claim form" in date.note
    assert [c.source for c in date.candidates] == ["claim_form"]


def test_document_agreeing_with_the_claim_form_confirms_it(db, add_document):
    add_document(fields=[{"key": "service_date", "value": "2026-09-14"}])

    date = facts(db).facts["service_date"]

    assert date.status == "confirmed"
    assert {c.source for c in date.candidates} == {"document", "claim_form"}
    doc = next(c for c in date.candidates if c.source == "document")
    assert doc.filename == "bill.pdf" and doc.page == 1 and doc.field_id is not None


def test_document_disagreeing_with_the_claim_form_is_a_conflict(db, add_document):
    add_document(fields=[{"key": "service_date", "value": "2026-09-15"}])

    date = facts(db).facts["service_date"]

    assert date.status == "conflict" and date.value is None
    assert set(date.values) == {"2026-09-15", "2026-09-14"}
    assert "bill.pdf" in date.note and "claim form" in date.note


def test_two_documents_disagreeing_is_a_conflict(db, add_document):
    add_document(fields=[{"key": "billed_total", "value": "145.00"}], name="a.pdf")
    add_document(fields=[{"key": "billed_total", "value": "150.00"}], name="b.pdf")

    assert facts(db).facts["billed_total"].status == "conflict"


def test_a_reviewer_correction_wins_over_the_extracted_value(db, add_document):
    add_document(
        fields=[
            {
                "key": "service_date",
                "value": "2026-09-15",
                "review": "corrected",
                "corrected_value": "09/14/2026",
            }
        ]
    )

    date = facts(db).facts["service_date"]

    assert date.status == "confirmed" and date.value == "2026-09-14"


def test_uncertain_or_low_confidence_readings_are_uncertain(db, add_document):
    add_document(
        fields=[
            {
                "key": "service_date",
                "value": "2026-09-14",
                "state": "uncertain",
                "confidence": 0.5,
                "reason": "The document gives more than one value (2026-09-14, 2026-09-15).",
            },
            {"key": "billed_total", "value": "145.00", "confidence": 0.6},
        ]
    )

    ev = facts(db)

    assert ev.facts["service_date"].status == "uncertain"
    assert "more than one value" in ev.facts["service_date"].note
    assert ev.facts["billed_total"].status == "uncertain"


def test_a_confirmed_reading_is_no_longer_uncertain(db, add_document):
    add_document(
        fields=[{"key": "billed_total", "value": "145.00", "confidence": 0.6,
                 "state": "uncertain", "review": "confirmed"}]
    )  # fmt: skip

    assert facts(db).facts["billed_total"].status == "confirmed"


def test_marked_uncertain_keeps_the_reviewer_note(db, add_document):
    add_document(
        fields=[{"key": "billed_total", "value": "145.00", "review": "marked_uncertain",
                 "review_note": "Total smudged on the scan."}]
    )  # fmt: skip

    total = facts(db).facts["billed_total"]

    assert total.status == "uncertain" and total.note == "Total smudged on the scan."


def test_not_found_fields_are_not_evidence(db, add_document):
    add_document(fields=[{"key": "billed_total", "value": None, "state": "not_found",
                          "confidence": 0}])  # fmt: skip

    assert facts(db).facts["billed_total"].status == "unconfirmed"


def test_codes_compare_as_sets(db, add_document):
    add_document(fields=[
        {"key": "diagnosis_codes", "value": "J06.9", "position": 0},
        {"key": "diagnosis_codes", "value": "R05.1", "position": 1},
    ])  # fmt: skip

    dx = facts(db).facts["diagnosis_codes"]

    assert dx.status == "confirmed" and set(dx.values) == {"J06.9", "R05.1"}


def test_a_filed_code_missing_from_the_documents_is_a_conflict(db, add_document):
    add_document(fields=[{"key": "procedure_codes", "value": "99214"}])

    procedures = facts(db).facts["procedure_codes"]

    assert procedures.status == "conflict"
    assert "99213" in procedures.note and "99214" in procedures.note


def test_coverage_start_comes_from_the_plan_records(db):
    start = facts(db).facts["coverage_start"]

    assert start.status == "confirmed" and start.value == "2026-01-01"
    assert start.candidates[0].source == "plan_record"


def test_a_policy_document_disagreeing_with_plan_records_is_a_conflict(db, add_document):
    add_document(kind="policy", name="policy.pdf",
                 fields=[{"key": "effective_date", "value": "2026-03-01"}])  # fmt: skip

    assert facts(db).facts["coverage_start"].status == "conflict"


def test_network_status_comes_from_the_provider_directory(db):
    network = facts(db).facts["network_status"]

    assert network.value == "in_network"


def test_unknown_provider_has_no_network_status(db):
    claim = CLAIM.model_copy(update={"provider_name": "Unlisted Clinic"})

    network = facts(db, claim).facts["network_status"]

    assert network.status == "missing" and "provider directory" in network.note


def test_pending_and_unread_documents_are_counted(db, add_document):
    add_document(status="running", name="reading.pdf")
    add_document(status="unreadable", name="photo.png")
    add_document(fields=[{"key": "service_date", "value": "2026-09-14"}], status="queued")

    ev = facts(db)

    assert ev.pending_documents == 2
    assert ev.unread_documents == ["photo.png"]
    # Values from a document that's still being read aren't used.
    assert ev.facts["service_date"].status == "unconfirmed"


def test_other_claims_documents_are_ignored(db, add_document):
    add_document(fields=[{"key": "service_date", "value": "2026-01-01"}], claim="DEMO-0002")

    assert facts(db).facts["service_date"].status == "unconfirmed"
