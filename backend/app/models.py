"""ORM models. Keep in sync with Alembic migrations in `alembic/versions/`."""

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base

CLAIM_STATUSES = ("received", "in_review", "needs_info", "approved", "denied")
DOCUMENT_KINDS = ("bill", "discharge_summary", "prescription", "policy")
EXTRACTION_STATUSES = ("queued", "running", "done", "unreadable", "not_configured", "failed")
FIELD_STATES = ("extracted", "uncertain", "not_found")
FIELD_REVIEWS = ("corrected", "confirmed", "marked_uncertain")


class Claim(Base):
    """A minimal health-insurance claim record for SYNTHETIC demo data only.

    `member_reference` is an opaque pseudonymous identifier, never a real name or
    member ID. The `is_synthetic` check constraint blocks non-demo rows.
    """

    __tablename__ = "claims"
    __table_args__ = (
        UniqueConstraint("claim_number", name="uq_claims_claim_number"),
        CheckConstraint(f"status IN {CLAIM_STATUSES!r}", name="ck_claims_status"),
        CheckConstraint("is_synthetic", name="ck_claims_synthetic_only"),
        CheckConstraint("billed_amount >= 0", name="ck_claims_billed_amount_nonnegative"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    claim_number: Mapped[str] = mapped_column(String(32))
    member_reference: Mapped[str] = mapped_column(String(64))
    provider_name: Mapped[str] = mapped_column(String(200))
    service_date: Mapped[date] = mapped_column(Date)
    procedure_code: Mapped[str] = mapped_column(String(16))
    diagnosis_code: Mapped[str] = mapped_column(String(16))
    billed_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    currency: Mapped[str] = mapped_column(String(3), server_default=text("'USD'"))
    status: Mapped[str] = mapped_column(String(20), server_default=text("'received'"), index=True)
    is_synthetic: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class ClaimDocument(Base):
    """A file uploaded to a claim. The bytes live in Supabase Storage at `storage_path`.

    `claim_number` has no foreign key: the demo claims are served from memory
    (see `app/routers/claims.py`), so the router validates it instead.
    """

    __tablename__ = "claim_documents"
    __table_args__ = (
        UniqueConstraint("storage_path", name="uq_claim_documents_storage_path"),
        CheckConstraint(f"kind IN {DOCUMENT_KINDS!r}", name="ck_claim_documents_kind"),
        CheckConstraint("size_bytes > 0", name="ck_claim_documents_size_positive"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    claim_number: Mapped[str] = mapped_column(String(32), index=True)
    kind: Mapped[str] = mapped_column(String(32))
    original_filename: Mapped[str] = mapped_column(String(255))
    content_type: Mapped[str] = mapped_column(String(100))
    size_bytes: Mapped[int] = mapped_column(BigInteger)
    storage_path: Mapped[str] = mapped_column(String(300))
    # Clerk user id (`sub`) of the uploader.
    uploaded_by: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class DocumentExtraction(Base):
    """The latest automated read of one uploaded document. One row per document."""

    __tablename__ = "document_extractions"
    __table_args__ = (
        UniqueConstraint("document_id", name="uq_document_extractions_document_id"),
        CheckConstraint(
            f"status IN {EXTRACTION_STATUSES!r}", name="ck_document_extractions_status"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    document_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("claim_documents.id", ondelete="CASCADE")
    )
    claim_number: Mapped[str] = mapped_column(String(32), index=True)
    status: Mapped[str] = mapped_column(String(20))
    # Human-readable explanation shown as is (why it's unreadable, failed, ...).
    detail: Mapped[str | None] = mapped_column(Text)
    page_count: Mapped[int | None] = mapped_column(Integer)
    model: Mapped[str | None] = mapped_column(String(200))
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ExtractedField(Base):
    """One value read from a document, plus any reviewer review of it.

    `value` is what the automation read and is never overwritten; a reviewer's
    correction goes in `corrected_value`, so both stay visible.
    """

    __tablename__ = "extracted_fields"
    __table_args__ = (
        UniqueConstraint(
            "extraction_id", "field_key", "position", name="uq_extracted_fields_key_position"
        ),
        CheckConstraint(f"state IN {FIELD_STATES!r}", name="ck_extracted_fields_state"),
        CheckConstraint(
            f"review IS NULL OR review IN {FIELD_REVIEWS!r}", name="ck_extracted_fields_review"
        ),
        CheckConstraint(
            "confidence >= 0 AND confidence <= 1", name="ck_extracted_fields_confidence"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    extraction_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("document_extractions.id", ondelete="CASCADE"), index=True
    )
    document_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    claim_number: Mapped[str] = mapped_column(String(32), index=True)
    field_key: Mapped[str] = mapped_column(String(64))
    position: Mapped[int] = mapped_column(Integer, default=0)
    label: Mapped[str] = mapped_column(String(100))
    value: Mapped[str | None] = mapped_column(String(500))
    page: Mapped[int | None] = mapped_column(Integer)
    snippet: Mapped[str | None] = mapped_column(Text)
    confidence: Mapped[Decimal] = mapped_column(Numeric(3, 2))
    state: Mapped[str] = mapped_column(String(20))
    reason: Mapped[str | None] = mapped_column(Text)
    rule_value: Mapped[str | None] = mapped_column(String(500))
    llm_value: Mapped[str | None] = mapped_column(String(500))
    review: Mapped[str | None] = mapped_column(String(20))
    corrected_value: Mapped[str | None] = mapped_column(String(500))
    review_note: Mapped[str | None] = mapped_column(String(500))
    reviewed_by: Mapped[str | None] = mapped_column(String(64))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
