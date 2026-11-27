"""Claim transactions: a read-only money ledger per claim.

Tracks billed charges, insurer payments, patient responsibility, and adjustments.
Rows are append-only; viewing is in scope, initiating payments is out of scope.
"""

from datetime import datetime
from typing import Annotated, get_args

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi import status as http_status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_user
from app.db import get_session
from app.models import ClaimTransaction
from app.schemas import (
    TransactionCreate,
    TransactionListResponse,
    TransactionOut,
    TransactionStatus,
    TransactionType,
)

router = APIRouter(prefix="/transactions", tags=["transactions"])

_TYPES: tuple[str, ...] = get_args(TransactionType)
_STATUSES: tuple[str, ...] = get_args(TransactionStatus)

DbSession = Annotated[Session, Depends(get_session)]
CurrentUser = Annotated[AuthenticatedUser, Depends(require_user)]


@router.get(
    "",
    response_model=TransactionListResponse,
    summary="List claim transactions, with optional type, status, date, and claim filters",
)
def list_transactions(
    session: DbSession,
    user: CurrentUser,
    claim_number: Annotated[str | None, Query(max_length=32)] = None,
    transaction_type: Annotated[str | None, Query(alias="type")] = None,
    status: Annotated[str | None, Query()] = None,
    from_date: Annotated[datetime | None, Query()] = None,
    to_date: Annotated[datetime | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> TransactionListResponse:
    if from_date is not None and to_date is not None and from_date > to_date:
        raise HTTPException(
            http_status.HTTP_422_UNPROCESSABLE_CONTENT,
            "The start date must be on or before the end date.",
        )
    statement = select(ClaimTransaction)
    if claim_number is not None:
        statement = statement.where(ClaimTransaction.claim_number == claim_number)
    if transaction_type is not None:
        if transaction_type not in _TYPES:
            raise HTTPException(
                http_status.HTTP_422_UNPROCESSABLE_CONTENT,
                f"Type must be one of: {', '.join(_TYPES)}.",
            )
        statement = statement.where(ClaimTransaction.transaction_type == transaction_type)
    if status is not None:
        if status not in _STATUSES:
            raise HTTPException(
                http_status.HTTP_422_UNPROCESSABLE_CONTENT,
                f"Status must be one of: {', '.join(_STATUSES)}.",
            )
        statement = statement.where(ClaimTransaction.status == status)
    if from_date is not None:
        statement = statement.where(ClaimTransaction.occurred_at >= from_date)
    if to_date is not None:
        statement = statement.where(ClaimTransaction.occurred_at <= to_date)
    statement = statement.order_by(
        ClaimTransaction.occurred_at.desc(), ClaimTransaction.created_at.desc()
    )
    count_statement = select(func.count()).select_from(statement.subquery())
    total = session.scalar(count_statement) or 0
    rows = session.scalars(statement.offset(offset).limit(limit)).all()
    return TransactionListResponse(
        transactions=[TransactionOut.model_validate(r) for r in rows],
        total=total,
    )


@router.post(
    "",
    response_model=TransactionOut,
    status_code=http_status.HTTP_201_CREATED,
    summary="Post one transaction to a claim (view-only: initiates no payment)",
)
def create_transaction(
    body: TransactionCreate,
    session: DbSession,
    user: CurrentUser,
) -> TransactionOut:
    from app.routers.claims import DEMO_CLAIMS, KNOWN_CLAIMS

    if body.claim_number not in KNOWN_CLAIMS:
        raise HTTPException(
            http_status.HTTP_404_NOT_FOUND,
            f"There's no claim {body.claim_number}. Choose another claim.",
        )
    claim = next(c for c in DEMO_CLAIMS if c.claim_number == body.claim_number)
    if body.currency != claim.currency:
        raise HTTPException(
            http_status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"Use {claim.currency} for claim {body.claim_number}.",
        )
    transaction = ClaimTransaction(
        claim_number=body.claim_number,
        transaction_type=body.transaction_type,
        amount=body.amount,
        currency=body.currency,
        status=body.status,
        reference=body.reference,
        occurred_at=body.occurred_at,
        posted_by=user.user_id,
    )
    session.add(transaction)
    session.commit()
    session.refresh(transaction)
    return TransactionOut.model_validate(transaction)
