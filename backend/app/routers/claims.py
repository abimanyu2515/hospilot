from datetime import date
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_user
from app.db import get_session
from app.models import ClaimTransaction
from app.schemas import (
    ClaimSummary,
    ClaimTransactionListResponse,
    DemoClaimsResponse,
    TransactionOut,
    TransactionStatus,
    TransactionSummary,
    TransactionSummaryAmounts,
    TransactionType,
)

router = APIRouter(prefix="/claims", tags=["claims"])

# Entirely fictional records generated for the demo. No real patient, member, or
# provider data. Served from memory so the demo works before the DB is seeded.
DEMO_CLAIMS: tuple[ClaimSummary, ...] = (
    ClaimSummary(
        claim_number="DEMO-0001",
        member_reference="SYN-MBR-1001",
        provider_name="Example Family Clinic",
        service_date=date(2026, 9, 14),
        procedure_code="99213",
        diagnosis_code="J06.9",
        billed_amount=Decimal("145.00"),
        currency="USD",
        status="received",
    ),
    ClaimSummary(
        claim_number="DEMO-0002",
        member_reference="SYN-MBR-1002",
        provider_name="Sample Imaging Center",
        service_date=date(2026, 9, 22),
        procedure_code="72148",
        diagnosis_code="M54.50",
        billed_amount=Decimal("1280.00"),
        currency="USD",
        status="in_review",
    ),
    ClaimSummary(
        claim_number="DEMO-0003",
        member_reference="SYN-MBR-1003",
        provider_name="Placeholder Physical Therapy",
        service_date=date(2026, 10, 3),
        procedure_code="97110",
        diagnosis_code="S83.511A",
        billed_amount=Decimal("210.50"),
        currency="USD",
        status="needs_info",
    ),
    ClaimSummary(
        claim_number="DEMO-0004",
        member_reference="SYN-MBR-1004",
        provider_name="Example General Hospital",
        service_date=date(2026, 8, 30),
        procedure_code="44970",
        diagnosis_code="K35.80",
        billed_amount=Decimal("18420.00"),
        currency="USD",
        status="approved",
    ),
    ClaimSummary(
        claim_number="DEMO-0005",
        member_reference="SYN-MBR-1005",
        provider_name="Demo Dermatology Group",
        service_date=date(2026, 9, 5),
        procedure_code="17000",
        diagnosis_code="L57.0",
        billed_amount=Decimal("320.00"),
        currency="USD",
        status="denied",
    ),
    ClaimSummary(
        claim_number="DEMO-0006",
        member_reference="SYN-MBR-1006",
        provider_name="Sample Cardiology Associates",
        service_date=date(2026, 10, 11),
        procedure_code="93306",
        diagnosis_code="I48.91",
        billed_amount=Decimal("2150.00"),
        currency="USD",
        status="in_review",
    ),
    ClaimSummary(
        claim_number="DEMO-0007",
        member_reference="SYN-MBR-1007",
        provider_name="Example Urgent Care",
        service_date=date(2026, 10, 28),
        procedure_code="12002",
        diagnosis_code="S61.411A",
        billed_amount=Decimal("389.00"),
        currency="USD",
        status="received",
    ),
    ClaimSummary(
        claim_number="DEMO-0008",
        member_reference="SYN-MBR-1008",
        provider_name="Placeholder Orthopedic Surgery Center",
        service_date=date(2026, 10, 19),
        procedure_code="29881",
        diagnosis_code="M23.221",
        billed_amount=Decimal("9875.00"),
        currency="USD",
        status="needs_info",
    ),
)


@router.get("/demo", response_model=DemoClaimsResponse, summary="Synthetic demo claims")
def list_demo_claims() -> DemoClaimsResponse:
    """Return a fixed set of synthetic claims for the dashboard demo."""
    return DemoClaimsResponse(
        claims=list(DEMO_CLAIMS),
        total=len(DEMO_CLAIMS),
        notice="Synthetic demo data. Contains no real patient information.",
    )


KNOWN_CLAIMS = frozenset(c.claim_number for c in DEMO_CLAIMS)
DbSession = Annotated[Session, Depends(get_session)]
CurrentUser = Annotated[AuthenticatedUser, Depends(require_user)]


def _known_claim(claim_number: Annotated[str, Path(max_length=32)]) -> str:
    if claim_number not in KNOWN_CLAIMS:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, f"There's no claim {claim_number}. Choose another claim."
        )
    return claim_number


@router.get(
    "/{claim_number}/transactions",
    response_model=ClaimTransactionListResponse,
    summary="List a claim's transactions",
)
def list_claim_transactions(
    claim_number: Annotated[str, Depends(_known_claim)],
    session: DbSession,
    user: CurrentUser,
    transaction_type: Annotated[TransactionType | None, Query(alias="type")] = None,
    transaction_status: Annotated[TransactionStatus | None, Query(alias="status")] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> ClaimTransactionListResponse:
    filters = [ClaimTransaction.claim_number == claim_number]
    if transaction_type is not None:
        filters.append(ClaimTransaction.transaction_type == transaction_type)
    if transaction_status is not None:
        filters.append(ClaimTransaction.status == transaction_status)
    total = session.scalar(select(func.count()).select_from(ClaimTransaction).where(*filters)) or 0
    rows = session.scalars(
        select(ClaimTransaction)
        .where(*filters)
        .order_by(ClaimTransaction.occurred_at.desc(), ClaimTransaction.created_at.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    grouped = session.execute(
        select(
            ClaimTransaction.transaction_type,
            ClaimTransaction.status,
            func.sum(ClaimTransaction.amount),
            func.count(),
        )
        .where(ClaimTransaction.claim_number == claim_number)
        .group_by(ClaimTransaction.transaction_type, ClaimTransaction.status)
    ).all()
    sums: dict[tuple[str, str], Decimal] = {}
    for kind, row_status, amount_sum, _count in grouped:
        sums[(kind, row_status)] = Decimal(amount_sum)

    def amount_for(types: tuple[str, ...], row_status: str) -> Decimal | None:
        matching = [sums[(kind, row_status)] for kind in types if (kind, row_status) in sums]
        return sum(matching, Decimal("0")) if matching else None

    def amounts_for(types: tuple[str, ...]) -> TransactionSummaryAmounts:
        return TransactionSummaryAmounts(
            recorded=amount_for(types, "recorded"),
            estimated=amount_for(types, "estimated"),
            pending=amount_for(types, "pending"),
        )

    billed = amounts_for(("billed",))
    approved = amounts_for(("billed", "adjustment"))
    paid = amounts_for(("insurer_payment",))
    outstanding = (
        max(Decimal("0"), approved.recorded - paid.recorded)
        if approved.recorded is not None and paid.recorded is not None
        else None
    )
    return ClaimTransactionListResponse(
        transactions=[TransactionOut.model_validate(row) for row in rows],
        total=total,
        summary=TransactionSummary(
            billed=billed,
            approved=approved,
            paid=paid,
            outstanding=TransactionSummaryAmounts(
                recorded=outstanding,
                estimated=None,
                pending=None,
            ),
        ),
    )
