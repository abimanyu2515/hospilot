"""Document extraction: one extraction per uploaded document, plus its fields.

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-27
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Keep in sync with app.models.
_STATUSES = "('queued', 'running', 'done', 'unreadable', 'not_configured', 'failed')"
_STATES = "('extracted', 'uncertain', 'not_found')"
_REVIEWS = "('corrected', 'confirmed', 'marked_uncertain')"
_TABLES = ("document_extractions", "extracted_fields")


def upgrade() -> None:
    op.create_table(
        "document_extractions",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "document_id",
            sa.Uuid(),
            sa.ForeignKey("claim_documents.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("claim_number", sa.String(32), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("detail", sa.Text(), nullable=True),
        sa.Column("page_count", sa.Integer(), nullable=True),
        sa.Column("model", sa.String(200), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.UniqueConstraint("document_id", name="uq_document_extractions_document_id"),
        sa.CheckConstraint(f"status IN {_STATUSES}", name="ck_document_extractions_status"),
    )
    op.create_index(
        "ix_document_extractions_claim_number", "document_extractions", ["claim_number"]
    )

    op.create_table(
        "extracted_fields",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "extraction_id",
            sa.Uuid(),
            sa.ForeignKey("document_extractions.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("document_id", sa.Uuid(), nullable=False),
        sa.Column("claim_number", sa.String(32), nullable=False),
        sa.Column("field_key", sa.String(64), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("label", sa.String(100), nullable=False),
        sa.Column("value", sa.String(500), nullable=True),
        sa.Column("page", sa.Integer(), nullable=True),
        sa.Column("snippet", sa.Text(), nullable=True),
        sa.Column("confidence", sa.Numeric(3, 2), nullable=False),
        sa.Column("state", sa.String(20), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("rule_value", sa.String(500), nullable=True),
        sa.Column("llm_value", sa.String(500), nullable=True),
        sa.Column("review", sa.String(20), nullable=True),
        sa.Column("corrected_value", sa.String(500), nullable=True),
        sa.Column("review_note", sa.String(500), nullable=True),
        sa.Column("reviewed_by", sa.String(64), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.UniqueConstraint(
            "extraction_id", "field_key", "position", name="uq_extracted_fields_key_position"
        ),
        sa.CheckConstraint(f"state IN {_STATES}", name="ck_extracted_fields_state"),
        sa.CheckConstraint(
            f"review IS NULL OR review IN {_REVIEWS}", name="ck_extracted_fields_review"
        ),
        sa.CheckConstraint(
            "confidence >= 0 AND confidence <= 1", name="ck_extracted_fields_confidence"
        ),
    )
    op.create_index("ix_extracted_fields_extraction_id", "extracted_fields", ["extraction_id"])
    op.create_index("ix_extracted_fields_claim_number", "extracted_fields", ["claim_number"])

    # Same lockdown as 0001/0002: only the backend (postgres role) touches these tables.
    for table in _TABLES:
        op.execute(f"ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY")
        op.execute(
            f"""
            DO $$
            DECLARE r text;
            BEGIN
                FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                        EXECUTE format('REVOKE ALL ON TABLE public.{table} FROM %I', r);
                    END IF;
                END LOOP;
            END $$;
            """
        )


def downgrade() -> None:
    op.drop_index("ix_extracted_fields_claim_number", table_name="extracted_fields")
    op.drop_index("ix_extracted_fields_extraction_id", table_name="extracted_fields")
    op.drop_table("extracted_fields")
    op.drop_index("ix_document_extractions_claim_number", table_name="document_extractions")
    op.drop_table("document_extractions")
