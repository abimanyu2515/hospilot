"""Create claim_documents and the private Supabase Storage bucket for uploads.

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-27
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Keep in sync with app.models.DOCUMENT_KINDS and app.documents limits.
_KINDS = "('bill', 'discharge_summary', 'prescription', 'policy')"
_BUCKET = "claim-documents"
_MAX_BYTES = 20 * 1024 * 1024
_MIME_TYPES = "ARRAY['application/pdf', 'image/jpeg', 'image/png', 'image/tiff']"


def upgrade() -> None:
    op.create_table(
        "claim_documents",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("claim_number", sa.String(32), nullable=False),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("original_filename", sa.String(255), nullable=False),
        sa.Column("content_type", sa.String(100), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("storage_path", sa.String(300), nullable=False),
        sa.Column("uploaded_by", sa.String(64), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.UniqueConstraint("storage_path", name="uq_claim_documents_storage_path"),
        sa.CheckConstraint(f"kind IN {_KINDS}", name="ck_claim_documents_kind"),
        sa.CheckConstraint("size_bytes > 0", name="ck_claim_documents_size_positive"),
    )
    op.create_index("ix_claim_documents_claim_number", "claim_documents", ["claim_number"])

    # Same lockdown as 0001: only the backend (postgres role) touches this table.
    op.execute("ALTER TABLE public.claim_documents ENABLE ROW LEVEL SECURITY")
    op.execute(
        """
        DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE format('REVOKE ALL ON TABLE public.claim_documents FROM %I', r);
                END IF;
            END LOOP;
        END $$;
        """
    )

    # Private bucket (public = false): objects are reachable only with the
    # service-role key the backend holds. Skipped on plain Postgres, which has
    # no `storage` schema. Supabase also enforces the size and MIME limits.
    op.execute(
        f"""
        DO $$
        BEGIN
            IF to_regclass('storage.buckets') IS NOT NULL THEN
                INSERT INTO storage.buckets
                    (id, name, public, file_size_limit, allowed_mime_types)
                VALUES ('{_BUCKET}', '{_BUCKET}', false, {_MAX_BYTES}, {_MIME_TYPES})
                ON CONFLICT (id) DO NOTHING;
            END IF;
        END $$;
        """
    )


def downgrade() -> None:
    # The bucket is left in place: deleting it would require deleting every
    # stored object first, which is not something a schema downgrade should do.
    op.drop_index("ix_claim_documents_claim_number", table_name="claim_documents")
    op.drop_table("claim_documents")
