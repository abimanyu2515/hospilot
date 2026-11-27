"""Extraction results for a claim's uploaded documents, re-runs, and reviewer reviews."""

import uuid
from typing import Annotated, get_args

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_user
from app.db import SessionFactory, get_session, get_session_factory
from app.extraction.llm import LLMAvailability, get_llm
from app.extraction.service import (
    effective_status,
    is_active,
    now,
    queue_extraction,
    run_extraction,
)
from app.models import ClaimDocument, DocumentExtraction, ExtractedField
from app.routers.documents import ClaimNumber
from app.schemas import (
    ClaimExtractionsResponse,
    DocumentExtractionOut,
    ExtractedFieldOut,
    FieldReviewIn,
    ReviewAction,
)
from app.storage import DocumentStorage, StorageError, get_storage

router = APIRouter(prefix="/claims/{claim_number}", tags=["extraction"])

DbSession = Annotated[Session, Depends(get_session)]
_ACTIONS: tuple[str, ...] = get_args(ReviewAction)
_MAX_TEXT = 500


def _out(
    document: ClaimDocument,
    extraction: DocumentExtraction | None,
    fields: list[ExtractedField],
) -> DocumentExtractionOut:
    if extraction is None:
        state, detail = "not_started", "This document hasn't been read yet."
    else:
        state, detail = effective_status(extraction)
    return DocumentExtractionOut(
        document_id=document.id,
        original_filename=document.original_filename,
        kind=document.kind,
        status=state,
        detail=detail,
        page_count=extraction.page_count if extraction else None,
        model=extraction.model if extraction else None,
        started_at=extraction.started_at if extraction else None,
        finished_at=extraction.finished_at if extraction else None,
        fields=[ExtractedFieldOut.model_validate(f) for f in fields],
    )


def _fields(session: Session, extraction_ids: list[uuid.UUID]) -> dict[uuid.UUID, list]:
    grouped: dict[uuid.UUID, list[ExtractedField]] = {i: [] for i in extraction_ids}
    if extraction_ids:
        rows = session.scalars(
            select(ExtractedField)
            .where(ExtractedField.extraction_id.in_(extraction_ids))
            .order_by(ExtractedField.created_at, ExtractedField.field_key, ExtractedField.position)
        ).all()
        for row in rows:
            grouped[row.extraction_id].append(row)
    return grouped


@router.get(
    "/extractions",
    response_model=ClaimExtractionsResponse,
    summary="Extraction results for every document uploaded to a claim",
)
def list_extractions(claim_number: ClaimNumber, session: DbSession) -> ClaimExtractionsResponse:
    rows = session.execute(
        select(ClaimDocument, DocumentExtraction)
        .outerjoin(DocumentExtraction, DocumentExtraction.document_id == ClaimDocument.id)
        .where(ClaimDocument.claim_number == claim_number)
        .order_by(ClaimDocument.created_at.desc(), ClaimDocument.id)
    ).all()
    fields = _fields(session, [e.id for _, e in rows if e is not None])
    extractions = [_out(d, e, fields[e.id] if e else []) for d, e in rows]
    return ClaimExtractionsResponse(extractions=extractions, total=len(extractions))


@router.post(
    "/documents/{document_id}/extraction",
    response_model=DocumentExtractionOut,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Read a document again",
    responses={409: {"description": "Already running, or reviewed fields would be replaced"}},
)
def rerun_extraction(
    claim_number: ClaimNumber,
    document_id: uuid.UUID,
    session: DbSession,
    session_factory: Annotated[SessionFactory, Depends(get_session_factory)],
    storage: Annotated[DocumentStorage, Depends(get_storage)],
    llm: Annotated[LLMAvailability, Depends(get_llm)],
    background: BackgroundTasks,
    force: Annotated[bool, Query(description="Replace reviewed fields")] = False,
) -> DocumentExtractionOut:
    document = session.get(ClaimDocument, document_id)
    if document is None or document.claim_number != claim_number:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That document isn't on this claim.")

    existing = session.scalars(
        select(DocumentExtraction).where(DocumentExtraction.document_id == document.id)
    ).one_or_none()
    if existing is not None:
        if is_active(existing):
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "This document is already being read. Wait for it to finish.",
            )
        reviewed = sum(
            1 for f in _fields(session, [existing.id])[existing.id] if f.review is not None
        )
        if reviewed and not force:
            noun = "field" if reviewed == 1 else "fields"
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"Reading this document again replaces {reviewed} reviewed {noun}. "
                "Confirm to continue.",
            )

    try:
        data = storage.get(document.storage_path)
    except StorageError as exc:
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "The file couldn't be fetched from storage right now. Try again.",
        ) from exc

    extraction = queue_extraction(session, document)
    session.commit()
    background.add_task(
        run_extraction,
        session_factory,
        extraction.id,
        document.kind,
        document.content_type,
        data,
        llm,
    )
    return _out(document, extraction, [])


@router.patch(
    "/extracted-fields/{field_id}",
    response_model=ExtractedFieldOut,
    summary="Correct, confirm, or flag an extracted field",
)
def review_field(
    claim_number: ClaimNumber,
    field_id: uuid.UUID,
    body: FieldReviewIn,
    session: DbSession,
    user: Annotated[AuthenticatedUser, Depends(require_user)],
) -> ExtractedFieldOut:
    field = session.get(ExtractedField, field_id)
    if field is None or field.claim_number != claim_number:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That field isn't on this claim.")
    if body.action not in _ACTIONS:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Choose correct, confirm, mark uncertain, or clear.",
        )

    note = (body.note or "").strip() or None
    if note and len(note) > _MAX_TEXT:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"Keep the note under {_MAX_TEXT} characters.",
        )

    if body.action == "clear":
        field.review = field.corrected_value = field.review_note = None
        field.reviewed_by = None
        field.reviewed_at = None
    else:
        corrected = None
        if body.action == "correct":
            corrected = " ".join((body.value or "").split())
            if not corrected:
                raise HTTPException(
                    status.HTTP_422_UNPROCESSABLE_CONTENT,
                    "Enter the corrected value, or cancel the edit.",
                )
            if len(corrected) > _MAX_TEXT:
                raise HTTPException(
                    status.HTTP_422_UNPROCESSABLE_CONTENT,
                    f"Keep the value under {_MAX_TEXT} characters.",
                )
        field.review = {
            "correct": "corrected",
            "confirm": "confirmed",
            "mark_uncertain": "marked_uncertain",
        }[body.action]
        field.corrected_value = corrected
        field.review_note = note
        field.reviewed_by = user.user_id
        field.reviewed_at = now()

    session.commit()
    session.refresh(field)
    return ExtractedFieldOut.model_validate(field)
