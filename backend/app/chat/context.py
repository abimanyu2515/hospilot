"""Assemble claim evidence and its citation metadata for the copilot."""

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.chat.demo_context import SEED_DETAILS, SEED_FIELDS, SEED_REVIEW
from app.coverage.evidence import gather_evidence
from app.coverage.policy import load_policy
from app.coverage.rules import evaluate
from app.extraction.service import effective_status
from app.models import (
    ClaimDocument,
    ClaimTransaction,
    DocumentExtraction,
    ExtractedField,
    ReviewerDecision,
)
from app.routers.claims import DEMO_CLAIMS
from app.schemas import ChatCitation

EvidenceKind = Literal[
    "document",
    "policy_clause",
    "claim_event",
    "claim_status",
    "automated_check",
    "reviewer_decision",
]


@dataclass(frozen=True)
class EvidenceSource:
    citation: ChatCitation
    content: str


@dataclass(frozen=True)
class ClaimContext:
    claim_number: str
    summary: str
    sources: list[EvidenceSource]
    latest_messages: list[tuple[str, str]]


def _citation(
    source_id: str,
    kind: EvidenceKind,
    label: str,
    *,
    document_id: str | None = None,
    page: int | None = None,
    locator: str | None = None,
    rule_id: str | None = None,
) -> ChatCitation:
    return ChatCitation(
        source_id=source_id,
        kind=kind,
        label=label,
        document_id=document_id,
        page=page,
        locator=locator,
        rule_id=rule_id,
    )


def _source(citation: ChatCitation, content: str) -> EvidenceSource:
    return EvidenceSource(citation=citation, content=content)


def _effective_status(claim_status: str, decisions: list[tuple[str, str, str]]) -> str:
    if not decisions:
        return claim_status
    latest = max(decisions, key=lambda item: _decision_time(item[2]))
    action = latest[0]
    return {
        "approve": "approved",
        "request_info": "needs_info",
        "reject": "denied",
    }.get(action, claim_status)


def _decision_time(value: str) -> datetime:
    parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    return parsed.replace(tzinfo=UTC) if parsed.tzinfo is None else parsed


def _recent_messages(
    session: Session, claim_number: str, reviewer_id: str
) -> list[tuple[str, str]]:
    from app.models import ChatConversation, ChatMessage

    conversation = session.scalar(
        select(ChatConversation).where(
            ChatConversation.claim_number == claim_number,
            ChatConversation.reviewer_id == reviewer_id,
        )
    )
    if conversation is None:
        return []
    rows = session.scalars(
        select(ChatMessage)
        .where(ChatMessage.conversation_id == conversation.id)
        .order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
        .limit(20)
    ).all()
    return [(row.role, row.content) for row in reversed(rows)]


def build_claim_context(
    session: Session,
    claim_number: str,
    reviewer_id: str,
) -> ClaimContext:
    claim = next(claim for claim in DEMO_CLAIMS if claim.claim_number == claim_number)
    details = SEED_DETAILS[claim_number]
    sources: list[EvidenceSource] = []
    decisions: list[tuple[str, str, str]] = []

    seeded_review = SEED_REVIEW.get(claim_number)
    if seeded_review:
        action = {
            "Approved the claim.": "approve",
            "Rejected the claim.": "reject",
            "Requested progress notes from the provider.": "request_info",
            "Requested an updated authorization from the provider.": "request_info",
        }[seeded_review["action"]]
        decisions.append((action, seeded_review["rationale"], seeded_review["at"]))
        sources.append(
            _source(
                _citation(
                    f"seed-decision-{claim_number}",
                    "reviewer_decision",
                    f"Recorded reviewer action by {seeded_review['reviewer']}",
                ),
                f"{seeded_review['action']} {seeded_review['rationale']}",
            )
        )

    db_decisions = session.scalars(
        select(ReviewerDecision)
        .where(ReviewerDecision.claim_number == claim_number)
        .order_by(ReviewerDecision.at, ReviewerDecision.id)
    ).all()
    for decision in db_decisions:
        at = decision.at.isoformat()
        decisions.append((decision.action, decision.rationale, at))
        sources.append(
            _source(
                _citation(
                    f"decision-{decision.id}",
                    "reviewer_decision",
                    f"Reviewer decision by {decision.reviewer}",
                ),
                f"{decision.action.replace('_', ' ')}: {decision.rationale}",
            )
        )

    status = _effective_status(claim.status, decisions)
    status_label = {
        "received": "Received",
        "in_review": "In review",
        "needs_info": "Needs information",
        "approved": "Approved",
        "denied": "Rejected",
    }[status]
    next_action = {
        "received": "Assign a reviewer",
        "in_review": "Review the claim evidence",
        "needs_info": "Wait for the requested information",
        "approved": "No action needed",
        "denied": "No action needed",
    }[status]
    owner = details["owner"] or "Unassigned"
    if decisions and max(decisions, key=lambda item: _decision_time(item[2]))[0] == "request_info":
        next_action = details["pending_action"]
    status_text = (
        f"Current claim status: {status_label}. Owner: {owner}. Next action: {next_action}."
    )
    if details["delay"]:
        status_text += f" Seeded demo delay note: {details['delay']}"
    sources.append(
        _source(
            _citation(f"status-{claim_number}", "claim_status", "Current claim status"),
            status_text,
        )
    )
    claim_summary = (
        f"{claim.claim_number}, provider {claim.provider_name}, service date "
        f"{claim.service_date.isoformat()}, procedure {claim.procedure_code}, diagnosis "
        f"{claim.diagnosis_code}, billed amount {claim.billed_amount} {claim.currency}."
    )
    sources.append(
        _source(
            _citation(f"claim-{claim_number}", "claim_status", "Claim as filed"),
            claim_summary,
        )
    )

    for index, field in enumerate(SEED_FIELDS.get(claim_number, ())):
        label, value, document_id, title, page, locator, confidence = field
        citation = _citation(
            f"seed-field-{claim_number}-{index}",
            "document",
            f"{title}, page {page}, {locator} (synthetic demo record)",
            document_id=document_id,
            page=page,
            locator=locator,
        )
        sources.append(
            _source(
                citation,
                f"{label}: {value}. Synthetic demo record extraction confidence: "
                f"{confidence:.0%}. This is not a verbatim document quote.",
            )
        )

    document_rows = session.execute(
        select(ClaimDocument, DocumentExtraction)
        .outerjoin(DocumentExtraction, DocumentExtraction.document_id == ClaimDocument.id)
        .where(ClaimDocument.claim_number == claim_number)
        .order_by(ClaimDocument.created_at, ClaimDocument.id)
    ).all()
    fields_by_extraction: dict[UUID, list[ExtractedField]] = {}
    extraction_ids = [extraction.id for _, extraction in document_rows if extraction]
    if extraction_ids:
        rows = session.scalars(
            select(ExtractedField)
            .where(ExtractedField.extraction_id.in_(extraction_ids))
            .order_by(ExtractedField.field_key, ExtractedField.position)
        ).all()
        for row in rows:
            fields_by_extraction.setdefault(row.extraction_id, []).append(row)

    for document, extraction in document_rows:
        state = effective_status(extraction)[0] if extraction else "not_started"
        if extraction and state == "done":
            for field in fields_by_extraction.get(extraction.id, []):
                value = field.corrected_value if field.review == "corrected" else field.value
                if value is None:
                    continue
                uncertainty = (
                    " Reviewer marked this value uncertain."
                    if field.review == "marked_uncertain"
                    else f" Uncertainty: {field.reason}."
                    if field.state == "uncertain"
                    else ""
                )
                sources.append(
                    _source(
                        _citation(
                            f"field-{field.id}",
                            "document",
                            f"{document.original_filename}, page {field.page or 'unknown'}, "
                            f"{field.label}",
                            document_id=str(document.id),
                            page=field.page,
                            locator=field.label,
                        ),
                        f"{field.label}: {value}. Confidence {float(field.confidence):.0%}."
                        f"{uncertainty} Source snippet: {field.snippet or 'No snippet saved.'}",
                    )
                )
        elif state in ("queued", "running", "not_started"):
            sources.append(
                _source(
                    _citation(
                        f"document-state-{document.id}",
                        "automated_check",
                        f"{document.original_filename} reading status",
                        document_id=str(document.id),
                    ),
                    f"{document.original_filename} has not finished being read. "
                    f"Current status: {state}.",
                )
            )
        else:
            detail = extraction.detail if extraction else "This document has not been read."
            sources.append(
                _source(
                    _citation(
                        f"document-state-{document.id}",
                        "automated_check",
                        f"{document.original_filename} reading status",
                        document_id=str(document.id),
                    ),
                    f"{document.original_filename} could not provide extracted evidence. "
                    f"Status: {state}. Detail: {detail}",
                )
            )

    policy = load_policy()
    evidence = gather_evidence(session, claim, policy)
    for result in evaluate(policy, evidence):
        clause = result.clause
        clause_id = result.rule.clause
        sources.append(
            _source(
                _citation(
                    f"check-{result.rule.id}",
                    "automated_check",
                    f"{result.rule.title}: {result.outcome.replace('_', ' ')}",
                    rule_id=result.rule.id,
                ),
                f"Automated check outcome: {result.outcome}. {result.explanation} "
                f"Uncertainty: {'; '.join(result.uncertainty) or 'None reported'}. "
                f"These checks do not decide coverage.",
            )
        )
        sources.append(
            _source(
                _citation(
                    f"clause-{clause_id}",
                    "policy_clause",
                    f"Policy section {clause.section}, {clause.title}",
                    rule_id=result.rule.id,
                    page=clause.page,
                ),
                f"Exact policy wording: {clause.quote}",
            )
        )

    for index, (title, detail, _, document_id, page) in enumerate(details["flags"]):
        source_document = None
        if document_id:
            source_document = next(
                (row[0] for row in document_rows if str(row[0].id) == document_id),
                None,
            )
        sources.append(
            _source(
                _citation(
                    f"seed-flag-{claim_number}-{index}",
                    "automated_check",
                    title,
                    document_id=str(source_document.id) if source_document else document_id,
                    page=page,
                ),
                f"Synthetic automated finding: {title}. {detail} This is not a coverage decision.",
            )
        )

    for index, (at, actor_type, actor_name, text) in enumerate(details["events"]):
        sources.append(
            _source(
                _citation(
                    f"event-{claim_number}-{index}",
                    "claim_event",
                    f"{actor_name}, {at}",
                ),
                f"Recorded synthetic claim event at {at}. Actor type: {actor_type}. "
                f"Actor: {actor_name}. Event: {text}",
            )
        )

    transactions = session.scalars(
        select(ClaimTransaction)
        .where(ClaimTransaction.claim_number == claim_number)
        .order_by(ClaimTransaction.occurred_at, ClaimTransaction.id)
    ).all()
    for transaction in transactions:
        sources.append(
            _source(
                _citation(
                    f"transaction-{transaction.id}",
                    "claim_event",
                    f"{transaction.transaction_type.replace('_', ' ')} transaction",
                ),
                f"Transaction {transaction.transaction_type}, amount {transaction.amount} "
                f"{transaction.currency}, status {transaction.status}, reference "
                f"{transaction.reference}, occurred at {transaction.occurred_at.isoformat()}.",
            )
        )

    return ClaimContext(
        claim_number=claim_number,
        summary=status_text,
        sources=sources,
        latest_messages=_recent_messages(session, claim_number, reviewer_id),
    )
