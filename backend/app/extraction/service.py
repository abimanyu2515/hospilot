"""Run an extraction and save it. Runs as a background task after the response is sent."""

import logging
import uuid
from collections import defaultdict
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.db import SessionFactory
from app.extraction.catalog import fields_for
from app.extraction.llm import LLMAvailability, LLMError, LLMField
from app.extraction.reconcile import FieldResult, reconcile
from app.extraction.rules import read_field
from app.extraction.text import Unreadable, read_text
from app.models import ClaimDocument, DocumentExtraction, ExtractedField

logger = logging.getLogger(__name__)

STALE_AFTER = timedelta(minutes=10)
INTERRUPTED = "Extraction was interrupted. Run it again."
UNEXPECTED = "Something went wrong while reading this document. Run extraction again."


@dataclass
class Outcome:
    status: str
    detail: str | None = None
    page_count: int | None = None
    model: str | None = None
    fields: list[FieldResult] = field(default_factory=list)


def now() -> datetime:
    return datetime.now(UTC)


def _aware(moment: datetime | None) -> datetime | None:
    # SQLite (tests) hands back naive datetimes; they were written in UTC.
    if moment is not None and moment.tzinfo is None:
        return moment.replace(tzinfo=UTC)
    return moment


def effective_status(
    extraction: DocumentExtraction, at: datetime | None = None
) -> tuple[str, str | None]:  # noqa: E501
    """Status as a reviewer should see it: a run that died with the server reads as failed."""
    if extraction.status in ("queued", "running"):
        since = _aware(extraction.started_at or extraction.created_at)
        if since is not None and (at or now()) - since > STALE_AFTER:
            return "failed", INTERRUPTED
    return extraction.status, extraction.detail


def is_active(extraction: DocumentExtraction) -> bool:
    return effective_status(extraction)[0] in ("queued", "running")


def queue_extraction(session: Session, document: ClaimDocument) -> DocumentExtraction:
    """Create or reset the document's extraction to `queued`. The caller commits."""
    extraction = session.scalars(
        select(DocumentExtraction).where(DocumentExtraction.document_id == document.id)
    ).one_or_none()
    if extraction is None:
        extraction = DocumentExtraction(
            id=uuid.uuid4(), document_id=document.id, claim_number=document.claim_number
        )
        session.add(extraction)
    else:
        session.execute(delete(ExtractedField).where(ExtractedField.extraction_id == extraction.id))
    extraction.status = "queued"
    extraction.detail = None
    extraction.page_count = None
    extraction.model = None
    extraction.started_at = None
    extraction.finished_at = None
    extraction.created_at = now()
    return extraction


def extract(kind: str, content_type: str, data: bytes, llm: LLMAvailability) -> Outcome:
    text = read_text(data, content_type)
    if isinstance(text, Unreadable):
        return Outcome("unreadable", text.reason, text.page_count)
    pages = text.pages
    if llm.client is None:
        return Outcome("not_configured", llm.reason, len(pages))

    specs = fields_for(kind)
    try:
        items = llm.client.extract(kind, pages, specs)
    except LLMError as exc:
        return Outcome("failed", str(exc), len(pages), llm.client.model)

    by_key: dict[str, list[LLMField]] = defaultdict(list)
    for item in items:
        by_key[item.key].append(item)  # unknown keys are simply never read
    results = [
        result
        for spec in specs
        for result in reconcile(spec, read_field(spec, pages), by_key[spec.key], pages)
    ]
    detail = None
    if getattr(llm.client, "truncated", False):
        detail = (
            f"This document is long, so only its first {llm.max_input_chars:,} characters "
            "were sent to the AI. Fields further on may be missing."
        )
    return Outcome("done", detail, len(pages), llm.client.model, results)


def _save(session: Session, extraction: DocumentExtraction, outcome: Outcome) -> None:
    session.execute(delete(ExtractedField).where(ExtractedField.extraction_id == extraction.id))
    for r in outcome.fields:
        session.add(
            ExtractedField(
                id=uuid.uuid4(),
                extraction_id=extraction.id,
                document_id=extraction.document_id,
                claim_number=extraction.claim_number,
                field_key=r.key,
                position=r.position,
                label=r.label,
                value=r.value[:500] if r.value else None,
                page=r.page,
                snippet=r.snippet,
                confidence=Decimal(str(round(r.confidence, 2))),
                state=r.state,
                reason=r.reason,
                rule_value=r.rule_value[:500] if r.rule_value else None,
                llm_value=r.llm_value[:500] if r.llm_value else None,
            )
        )
    extraction.status = outcome.status
    extraction.detail = outcome.detail
    extraction.page_count = outcome.page_count
    extraction.model = outcome.model
    extraction.finished_at = now()


def run_extraction(
    session_factory: SessionFactory,
    extraction_id: uuid.UUID,
    kind: str,
    content_type: str,
    data: bytes,
    llm: LLMAvailability,
) -> None:
    """Background task. Never raises: every failure ends as a `failed` row with a reason."""
    try:
        with session_factory() as session:
            extraction = session.get(DocumentExtraction, extraction_id)
            if extraction is None:  # document removed before the task ran
                return
            extraction.status = "running"
            extraction.started_at = now()
            session.commit()

            outcome = extract(kind, content_type, data, llm)
            _save(session, extraction, outcome)
            session.commit()
    except Exception:
        logger.exception("Extraction %s failed", extraction_id)
        try:
            with session_factory() as session:
                extraction = session.get(DocumentExtraction, extraction_id)
                if extraction is not None:
                    extraction.status = "failed"
                    extraction.detail = UNEXPECTED
                    extraction.finished_at = now()
                    session.commit()
        except Exception:
            logger.exception("Couldn't record failure of extraction %s", extraction_id)
