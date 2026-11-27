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
    Numeric,
    String,
    UniqueConstraint,
    Uuid,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base

CLAIM_STATUSES = ("received", "in_review", "needs_info", "approved", "denied")
DOCUMENT_KINDS = ("bill", "discharge_summary", "prescription", "policy")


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
