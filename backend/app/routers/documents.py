"""Claim document uploads: one file per request, so each file succeeds or fails alone."""

import logging
import uuid
from typing import Annotated, get_args

from fastapi import (
    APIRouter,
    BackgroundTasks,
    Depends,
    File,
    Form,
    HTTPException,
    Path,
    UploadFile,
    status,
)
from sqlalchemy import delete, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_user
from app.db import SessionFactory, get_session, get_session_factory
from app.documents import validate_upload
from app.extraction.llm import LLMAvailability, get_llm
from app.extraction.service import queue_extraction, run_extraction
from app.models import ClaimDocument, DocumentExtraction, ExtractedField
from app.routers.claims import DEMO_CLAIMS
from app.schemas import ClaimDocumentOut, ClaimDocumentsResponse, DocumentKind
from app.storage import DocumentStorage, StorageError, get_storage

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/claims/{claim_number}/documents", tags=["documents"])

_KNOWN_CLAIMS = frozenset(c.claim_number for c in DEMO_CLAIMS)
_KINDS: tuple[str, ...] = get_args(DocumentKind)


def known_claim(claim_number: Annotated[str, Path(max_length=32)]) -> str:
    if claim_number not in _KNOWN_CLAIMS:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, f"There's no claim {claim_number}. Choose another claim."
        )
    return claim_number


ClaimNumber = Annotated[str, Depends(known_claim)]
DbSession = Annotated[Session, Depends(get_session)]
Storage = Annotated[DocumentStorage, Depends(get_storage)]


@router.get("", response_model=ClaimDocumentsResponse, summary="List a claim's uploaded documents")
def list_documents(claim_number: ClaimNumber, session: DbSession) -> ClaimDocumentsResponse:
    rows = session.scalars(
        select(ClaimDocument)
        .where(ClaimDocument.claim_number == claim_number)
        .order_by(ClaimDocument.created_at.desc(), ClaimDocument.id)
    ).all()
    documents = [ClaimDocumentOut.model_validate(r) for r in rows]
    return ClaimDocumentsResponse(documents=documents, total=len(documents))


@router.post(
    "",
    response_model=ClaimDocumentOut,
    status_code=status.HTTP_201_CREATED,
    summary="Upload one document to a claim",
    responses={
        413: {"description": "File is larger than 20 MB"},
        415: {"description": "Not a PDF, JPG, PNG, or TIFF, or contents don't match"},
    },
)
def upload_document(
    claim_number: ClaimNumber,
    session: DbSession,
    storage: Storage,
    user: Annotated[AuthenticatedUser, Depends(require_user)],
    session_factory: Annotated[SessionFactory, Depends(get_session_factory)],
    llm: Annotated[LLMAvailability, Depends(get_llm)],
    background: BackgroundTasks,
    file: Annotated[UploadFile, File(description="PDF, JPG, PNG, or TIFF, up to 20 MB")],
    kind: Annotated[str, Form(description=f"One of: {', '.join(_KINDS)}")],
) -> ClaimDocumentOut:
    if kind not in _KINDS:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Choose a document type: bill, discharge summary, prescription, or policy.",
        )
    validated = validate_upload(file.filename, file.file)

    document_id = uuid.uuid4()
    storage_path = f"{claim_number}/{document_id}{validated.extension}"
    try:
        storage.put(storage_path, validated.data, validated.content_type)
    except StorageError as exc:
        logger.warning("Upload to storage failed for %s", storage_path, exc_info=exc)
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "The file couldn't be stored right now. Try the upload again.",
        ) from exc

    document = ClaimDocument(
        id=document_id,
        claim_number=claim_number,
        kind=kind,
        original_filename=validated.filename,
        content_type=validated.content_type,
        size_bytes=len(validated.data),
        storage_path=storage_path,
        uploaded_by=user.user_id,
    )
    try:
        session.add(document)
        session.commit()
        session.refresh(document)
    except SQLAlchemyError as exc:
        session.rollback()
        logger.warning("Saving document row failed for %s", storage_path, exc_info=exc)
        # Don't leave an object nothing points to.
        try:
            storage.delete(storage_path)
        except StorageError:
            logger.error("Orphaned storage object %s", storage_path)
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "The file couldn't be saved to the claim right now. Try the upload again.",
        ) from exc

    # Read the file after the response is sent. The upload has already succeeded, so a
    # failure here only leaves the document "not read yet", which can be re-run.
    try:
        extraction = queue_extraction(session, document)
        session.commit()
    except SQLAlchemyError:
        session.rollback()
        logger.warning("Couldn't queue extraction for %s", storage_path, exc_info=True)
    else:
        background.add_task(
            run_extraction,
            session_factory,
            extraction.id,
            kind,
            validated.content_type,
            validated.data,
            llm,
        )

    return ClaimDocumentOut.model_validate(document)


@router.delete(
    "/{document_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove an uploaded document from a claim",
)
def delete_document(
    claim_number: ClaimNumber,
    document_id: uuid.UUID,
    session: DbSession,
    storage: Storage,
) -> None:
    document = session.get(ClaimDocument, document_id)
    if document is None or document.claim_number != claim_number:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That document isn't on this claim.")

    # Remove the row and the object together: if storage fails, the row stays.
    # Extraction rows cascade in Postgres; deleting them here also covers SQLite.
    session.execute(delete(ExtractedField).where(ExtractedField.document_id == document.id))
    session.execute(delete(DocumentExtraction).where(DocumentExtraction.document_id == document.id))
    session.delete(document)
    session.flush()
    try:
        storage.delete(document.storage_path)
    except StorageError as exc:
        session.rollback()
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY,
            "The document couldn't be removed right now. Try again.",
        ) from exc
    session.commit()
