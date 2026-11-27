"""Gather the claim facts that coverage checks need, from every source, without guessing.

Each fact keeps every candidate value with its source (an uploaded document's extracted
field, the claim as filed, or the plan's own records) so a check can show exactly what
it relied on. When sources disagree the fact is a conflict; when nothing supports it,
it is missing. Neither is ever resolved by picking a value.
"""

import uuid
from dataclasses import dataclass, field
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.coverage.policy import Policy
from app.extraction.catalog import ValueType
from app.extraction.service import effective_status
from app.extraction.values import collapse, normalize, same
from app.models import ClaimDocument, DocumentExtraction, ExtractedField
from app.schemas import ClaimSummary

# Below this, an unreviewed extracted value counts as uncertain (the UI's "Low" band).
LOW_CONFIDENCE = 0.75

SOURCE_LABEL = {"claim_form": "claim form", "plan_record": "plan records"}


@dataclass(frozen=True)
class Candidate:
    source: str  # document | claim_form | plan_record
    value: str
    uncertain: bool = False
    reason: str | None = None
    document_id: uuid.UUID | None = None
    filename: str | None = None
    document_kind: str | None = None
    page: int | None = None
    snippet: str | None = None
    confidence: float | None = None
    field_id: uuid.UUID | None = None
    field_state: str | None = None
    review: str | None = None

    def where(self) -> str:
        if self.source != "document":
            return SOURCE_LABEL[self.source]
        return f"{self.filename}, page {self.page}" if self.page else str(self.filename)


@dataclass
class Fact:
    key: str
    label: str
    type: ValueType
    multi: bool = False
    candidates: list[Candidate] = field(default_factory=list)
    status: str = "missing"  # confirmed | unconfirmed | uncertain | conflict | missing
    values: tuple[str, ...] = ()
    note: str | None = None

    @property
    def value(self) -> str | None:
        """The single resolved value, or None when it's missing or in conflict."""
        if self.status in ("missing", "conflict") or not self.values:
            return None
        return self.values[0]

    @property
    def usable(self) -> bool:
        return self.status not in ("missing", "conflict")


@dataclass
class Evidence:
    claim_number: str
    facts: dict[str, Fact]
    # Uploaded documents still being read: their values aren't in yet.
    pending_documents: int = 0
    # Uploaded documents that couldn't be read (no text, not set up, failed, not started).
    unread_documents: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class _FactSpec:
    label: str
    type: ValueType
    multi: bool
    # (document kind, extracted field key) pairs that supply this fact.
    fields: tuple[tuple[str, str], ...]
    # ClaimSummary attribute holding the as-filed value, if the claim form has one.
    filed: str | None


_ALL_KINDS = ("bill", "discharge_summary", "prescription", "policy")

FACTS: dict[str, _FactSpec] = {
    "service_date": _FactSpec("Date of service", "date", False, (("bill", "service_date"),),
                              "service_date"),
    "procedure_codes": _FactSpec(
        "Procedure codes", "procedure", True,
        (("bill", "procedure_codes"), ("discharge_summary", "procedures")), "procedure_code",
    ),
    "diagnosis_codes": _FactSpec(
        "Diagnosis codes", "icd10", True,
        (
            ("bill", "diagnosis_codes"),
            ("discharge_summary", "primary_diagnosis"),
            ("discharge_summary", "other_diagnoses"),
            ("prescription", "diagnosis_code"),
        ),
        "diagnosis_code",
    ),
    "provider_name": _FactSpec(
        "Provider", "text", False,
        (("bill", "provider_name"), ("discharge_summary", "provider_name")), "provider_name",
    ),
    "billed_total": _FactSpec("Total billed", "money", False, (("bill", "billed_total"),),
                              "billed_amount"),
    "member_reference": _FactSpec(
        "Member reference", "id", False, tuple((k, "member_reference") for k in _ALL_KINDS),
        "member_reference",
    ),
    "coverage_start": _FactSpec("Coverage start", "date", False,
                                (("policy", "effective_date"),), None),
}  # fmt: skip


def _filed_value(value_type: ValueType, raw: object) -> str | None:
    if raw is None:
        return None
    if isinstance(raw, Decimal):
        return str(raw.quantize(Decimal("0.01")))
    if hasattr(raw, "isoformat"):
        return raw.isoformat()
    return normalize(value_type, str(raw)) or collapse(str(raw)) or None


def _document_candidate(
    value_type: ValueType, row: ExtractedField, document: ClaimDocument
) -> Candidate | None:
    raw = row.corrected_value if row.review == "corrected" else row.value
    if raw is None or (row.state == "not_found" and row.review != "corrected"):
        return None
    reviewed = row.review in ("confirmed", "corrected")
    confidence = float(row.confidence)
    uncertain = row.review == "marked_uncertain" or (
        not reviewed and (row.state == "uncertain" or confidence < LOW_CONFIDENCE)
    )
    reason = None
    if uncertain:
        reason = row.review_note if row.review == "marked_uncertain" else row.reason
        reason = reason or "The reading is uncertain. Check it against the source."
    return Candidate(
        source="document",
        value=normalize(value_type, raw) or collapse(raw),
        uncertain=uncertain,
        reason=reason,
        document_id=document.id,
        filename=document.original_filename,
        document_kind=document.kind,
        page=row.page,
        snippet=row.snippet,
        confidence=confidence,
        field_id=row.id,
        field_state=row.state,
        review=row.review,
    )


def _distinct(value_type: ValueType, values: list[str]) -> list[str]:
    out: list[str] = []
    for v in values:
        if not any(same(value_type, v, seen) or v == seen for seen in out):
            out.append(v)
    return out


def resolve(fact: Fact) -> Fact:
    """Set the fact's status, resolved values and note from its candidates."""
    docs = [c for c in fact.candidates if c.source == "document"]
    others = [c for c in fact.candidates if c.source != "document"]
    if not fact.candidates:
        fact.status, fact.values = "missing", ()
        fact.note = fact.note or "Not on the claim form or in any uploaded document."
        return fact

    ordered = [c.value for c in docs + others]
    distinct = _distinct(fact.type, ordered)
    if fact.multi:
        doc_values = _distinct(fact.type, [c.value for c in docs])
        unsupported = [
            c for c in others if doc_values and not any(same(fact.type, c.value, d)
                                                        for d in doc_values)
        ]  # fmt: skip
        if unsupported:
            fact.status, fact.values = "conflict", tuple(distinct)
            listed = ", ".join(c.value for c in unsupported)
            fact.note = (
                f"The {unsupported[0].where()} lists {listed}, but the documents list "
                f"{', '.join(doc_values)}."
            )
            return fact
    elif len(distinct) > 1:
        fact.status, fact.values = "conflict", tuple(distinct)
        parts = []
        for value in distinct:
            where = "; ".join(c.where() for c in fact.candidates if same(fact.type, c.value, value)
                              or c.value == value)  # fmt: skip
            parts.append(f"{value} ({where})")
        fact.note = f"The sources give different values: {', '.join(parts)}."
        return fact

    fact.values = tuple(distinct)
    shaky = [c for c in docs if c.uncertain]
    if shaky:
        fact.status = "uncertain"
        fact.note = " ".join(dict.fromkeys(c.reason or "" for c in shaky)).strip()
    elif not docs and not any(c.source == "plan_record" for c in others):
        fact.status = "unconfirmed"
        fact.note = "Only on the claim form. No uploaded document confirms it."
    else:
        fact.status = "confirmed"
        fact.note = None
    return fact


def gather_evidence(session: Session, claim: ClaimSummary, policy: Policy) -> Evidence:
    rows = session.execute(
        select(ClaimDocument, DocumentExtraction)
        .outerjoin(DocumentExtraction, DocumentExtraction.document_id == ClaimDocument.id)
        .where(ClaimDocument.claim_number == claim.claim_number)
        .order_by(ClaimDocument.created_at, ClaimDocument.id)
    ).all()

    done: dict[uuid.UUID, ClaimDocument] = {}
    pending = 0
    unread: list[str] = []
    for document, extraction in rows:
        state = effective_status(extraction)[0] if extraction else "not_started"
        if state == "done":
            done[extraction.id] = document
        elif state in ("queued", "running"):
            pending += 1
        else:
            unread.append(document.original_filename)

    fields: list[ExtractedField] = []
    if done:
        fields = list(
            session.scalars(
                select(ExtractedField)
                .where(ExtractedField.extraction_id.in_(list(done)))
                .order_by(ExtractedField.created_at, ExtractedField.field_key,
                          ExtractedField.position)
            ).all()
        )  # fmt: skip

    facts: dict[str, Fact] = {}
    for key, spec in FACTS.items():
        fact = Fact(key, spec.label, spec.type, spec.multi)
        sources = set(spec.fields)
        for row in fields:
            document = done[row.extraction_id]
            if (document.kind, row.field_key) in sources and (
                c := _document_candidate(spec.type, row, document)
            ):
                fact.candidates.append(c)
        if spec.filed and (v := _filed_value(spec.type, getattr(claim, spec.filed))):
            fact.candidates.append(Candidate(source="claim_form", value=v))
        facts[key] = fact

    for key in ("service_date", "procedure_codes", "diagnosis_codes", "provider_name",
                "billed_total", "member_reference"):  # fmt: skip
        resolve(facts[key])

    # The plan's enrollment record supplies the coverage start, looked up by member.
    coverage = facts["coverage_start"]
    member = facts["member_reference"]
    if member.value and (enrollment := policy.enrollments.get(member.value)):
        coverage.candidates.append(
            Candidate(source="plan_record", value=enrollment.coverage_start.isoformat())
        )
    elif not coverage.candidates:
        coverage.note = (
            "The member reference is unclear, so the plan's enrollment record can't be found."
            if not member.usable
            else f"The plan has no enrollment record for {member.value}, and no uploaded "
            "policy gives a coverage start."
        )
    resolve(coverage)

    facts["network_status"] = _network_fact(facts["provider_name"], policy)
    return Evidence(claim.claim_number, facts, pending, unread)


def _network_fact(provider: Fact, policy: Policy) -> Fact:
    fact = Fact("network_status", "Network status", "text")
    if not provider.usable:
        fact.status = "missing"
        fact.note = "The provider is unclear, so its network status can't be looked up."
        return fact
    name = provider.value or ""
    status = policy.network_status(name)
    if status is None:
        status = next((s for n, s in policy.network.items() if same("text", n, name)), None)
    if status is None:
        fact.status = "missing"
        fact.note = f"{name} isn't in the plan's provider directory."
        return fact
    fact.candidates.append(Candidate(source="plan_record", value=status))
    return resolve(fact)
