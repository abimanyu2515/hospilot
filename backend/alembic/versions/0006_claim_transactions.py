"""Claim transactions: read-only money ledger per claim.

Revision ID: 0006
Revises: 0005
Create Date: 2026-11-28
"""
from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_TABLE = "claim_transactions"


def upgrade() -> None:
    op.create_table(
        _TABLE,
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("claim_number", sa.String(32), nullable=False),
        sa.Column("transaction_type", sa.String(32), nullable=False),
        sa.Column("amount", sa.Numeric(12, 2), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False, server_default=sa.text("'USD'")),
        sa.Column("status", sa.String(16), nullable=False, server_default=sa.text("'recorded'")),
        sa.Column("reference", sa.String(255), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("posted_by", sa.String(64), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "transaction_type IN ('billed', 'insurer_payment', 'patient_responsibility', 'adjustment')",
            name="ck_claim_transactions_type",
        ),
        sa.CheckConstraint(
            "status IN ('recorded', 'estimated', 'pending')",
            name="ck_claim_transactions_status",
        ),
        sa.CheckConstraint("amount >= 0", name="ck_claim_transactions_amount_nonnegative"),
    )
    op.create_index("ix_claim_transactions_claim_number", _TABLE, ["claim_number"])

    # Same lockdown as 0001-0005: only the backend (postgres role) touches this table.
    op.execute(f"ALTER TABLE public.{_TABLE} ENABLE ROW LEVEL SECURITY")
    op.execute(
        f"""
        DO $$
        DECLARE r text;
        BEGIN
            FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
                IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
                    EXECUTE format('REVOKE ALL ON TABLE public.{_TABLE} FROM %I', r);
                END IF;
            END LOOP;
        END $$;
        """
    )


def downgrade() -> None:
    op.drop_index("ix_claim_transactions_claim_number", table_name=_TABLE)
    op.drop_table(_TABLE)
