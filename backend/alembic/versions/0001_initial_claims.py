"""Enable pgvector and create the synthetic-only claims table.

Revision ID: 0001
Revises:
Create Date: 2026-11-27
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # pgvector lets this same database store embeddings later; no vector
    # columns are created yet. Supabase installs extensions in the `extensions`
    # schema (it already exists there; created here only for plain Postgres).
    op.execute("CREATE SCHEMA IF NOT EXISTS extensions")
    op.execute("CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions")

    op.create_table(
        "claims",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("claim_number", sa.String(32), nullable=False),
        sa.Column("member_reference", sa.String(64), nullable=False),
        sa.Column("provider_name", sa.String(200), nullable=False),
        sa.Column("service_date", sa.Date(), nullable=False),
        sa.Column("procedure_code", sa.String(16), nullable=False),
        sa.Column("diagnosis_code", sa.String(16), nullable=False),
        sa.Column("billed_amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("currency", sa.String(3), server_default=sa.text("'USD'"), nullable=False),
        sa.Column("status", sa.String(20), server_default=sa.text("'received'"), nullable=False),
        sa.Column("is_synthetic", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.UniqueConstraint("claim_number", name="uq_claims_claim_number"),
        sa.CheckConstraint(
            "status IN ('received', 'in_review', 'needs_info', 'approved', 'denied')",
            name="ck_claims_status",
        ),
        sa.CheckConstraint("is_synthetic", name="ck_claims_synthetic_only"),
        sa.CheckConstraint("billed_amount >= 0", name="ck_claims_billed_amount_nonnegative"),
    )
    op.create_index("ix_claims_status", "claims", ["status"])

    # Supabase exposes the `public` schema through its Data API. Only the backend
    # (connecting as `postgres`, which bypasses RLS) may touch these tables, so
    # enable RLS with no policies and revoke API-role grants: anon/authenticated
    # get nothing even if Data API exposure is later switched on.
    for table in ("claims", "alembic_version"):
        op.execute(f"ALTER TABLE public.{table} ENABLE ROW LEVEL SECURITY")
        op.execute(_revoke_api_roles(f"public.{table}"))


def _revoke_api_roles(table: str) -> str:
    # The anon/authenticated roles exist on Supabase but not on plain Postgres.
    return f"""
        DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE format('REVOKE ALL ON TABLE {table} FROM %I', r);
                END IF;
            END LOOP;
        END $$;
    """


def downgrade() -> None:
    op.drop_index("ix_claims_status", table_name="claims")
    op.drop_table("claims")
    op.execute("ALTER TABLE public.alembic_version DISABLE ROW LEVEL SECURITY")
    # The vector extension is left installed; other objects may depend on it.
