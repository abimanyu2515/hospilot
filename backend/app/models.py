"""ORM models. Keep in sync with Alembic migrations in `alembic/versions/`."""

import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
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
DECISION_ACTIONS = ("approve", "request_info", "reject")
TRANSACTION_TYPES = ("billed", "insurer_payment", "patient_responsibility", "adjustment")
TRANSACTION_STATUSES = ("recorded", "estimated", "pending")
CHAT_MESSAGE_ROLES = ("user", "assistant")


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


class ClaimTransaction(Base):
    """One money movement on a claim: billed charge, insurer payment, patient
    responsibility, or adjustment.

    Rows are append-only: a wrong posting is corrected with a new offsetting
    transaction, never an edit. `status` marks whether the amount is recorded
    (posted against a source record), estimated (the reviewer's best read), or
    pending (expected but not yet posted).
    """

    __tablename__ = "claim_transactions"
    __table_args__ = (
        CheckConstraint(
            f"transaction_type IN {TRANSACTION_TYPES!r}",
            name="ck_claim_transactions_type",
        ),
        CheckConstraint(
            f"status IN {TRANSACTION_STATUSES!r}",
            name="ck_claim_transactions_status",
        ),
        CheckConstraint("amount >= 0", name="ck_claim_transactions_amount_nonnegative"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    claim_number: Mapped[str] = mapped_column(String(32), index=True)
    transaction_type: Mapped[str] = mapped_column(String(32))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    currency: Mapped[str] = mapped_column(String(3), server_default=text("'USD'"))
    status: Mapped[str] = mapped_column(String(16), server_default=text("'recorded'"))
    # Source or reference, e.g. EOB number, payment reference, adjustment code.
    reference: Mapped[str] = mapped_column(String(255))
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # Clerk user id (`sub`) of the reviewer who posted it.
    posted_by: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ReviewerDecision(Base):
    """A reviewer's decision on a claim: approve, request information, or reject.

    Every decision is attributable: it records the Clerk reviewer (`sub`), the
    rationale, and when it was made. It drives the claim's effective status and
    appears in the claim's audit trail. Automated checks inform the decision but
    never make it.
    """

    __tablename__ = "reviewer_decisions"
    __table_args__ = (
        CheckConstraint(f"action IN {DECISION_ACTIONS!r}", name="ck_reviewer_decisions_action"),
        CheckConstraint(
            "length(trim(rationale)) > 0", name="ck_reviewer_decisions_rationale_nonempty"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    claim_number: Mapped[str] = mapped_column(String(32), index=True)
    action: Mapped[str] = mapped_column(String(32))
    rationale: Mapped[str] = mapped_column(String(1000))
    # Clerk user id (`sub`) of the reviewer who made the decision.
    reviewer: Mapped[str] = mapped_column(String(64))
    at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    origin: Mapped[str] = mapped_column(String(16), server_default=text("'local'"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class CoverageCheckReview(Base):
    """A reviewer's acknowledgement of one coverage check on a claim.

    It records that a person looked at the check, never a coverage decision, and never
    changes the check's outcome. `evidence_fingerprint` is the check's fingerprint when it
    was reviewed: once the evidence changes the fingerprints differ and the review is stale.
    """

    __tablename__ = "coverage_check_reviews"
    __table_args__ = (
        UniqueConstraint("claim_number", "rule_id", name="uq_coverage_check_reviews_claim_rule"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    claim_number: Mapped[str] = mapped_column(String(32), index=True)
    rule_id: Mapped[str] = mapped_column(String(64))
    evidence_fingerprint: Mapped[str] = mapped_column(String(64))
    note: Mapped[str] = mapped_column(String(500))
    # Clerk user id (`sub`) of the reviewer.
    reviewed_by: Mapped[str] = mapped_column(String(64))
    reviewed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ChatConversation(Base):
    """One private copilot thread per reviewer and synthetic claim."""

    __tablename__ = "chat_conversations"
    __table_args__ = (
        UniqueConstraint(
            "claim_number", "reviewer_id", name="uq_chat_conversations_claim_reviewer"
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    claim_number: Mapped[str] = mapped_column(String(32), index=True)
    reviewer_id: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class ChatMessage(Base):
    """A saved user question or complete, citation checked copilot answer."""

    __tablename__ = "chat_messages"
    __table_args__ = (
        CheckConstraint(
            f"role IN {CHAT_MESSAGE_ROLES!r}",
            name="ck_chat_messages_role",
        ),
        CheckConstraint("length(trim(content)) > 0", name="ck_chat_messages_content_nonempty"),
        Index(
            "ix_chat_messages_conversation_created",
            "conversation_id",
            "created_at",
            "id",
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("chat_conversations.id", ondelete="CASCADE"), index=True
    )
    role: Mapped[str] = mapped_column(String(16))
    content: Mapped[str] = mapped_column(Text)
    citations: Mapped[list[dict[str, object]]] = mapped_column(
        JSON, default=list, server_default=text("'[]'")
    )
    suggestions: Mapped[list[str]] = mapped_column(JSON, default=list, server_default=text("'[]'"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
