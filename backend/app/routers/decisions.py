"""Reviewer decisions on a claim: approve, request information, or reject.

Decisions are attributable (Clerk reviewer, rationale, timestamp) and drive the
claim's effective status. Automated checks inform the decision but never make it.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_user
from app.db import get_session
from app.extraction.service import now
from app.models import ReviewerDecision
from app.routers.claims import DEMO_CLAIMS
from app.schemas import DecisionCreate, DecisionOut

router = APIRouter(prefix="/decisions", tags=["decisions"])

_MAX_RATIONALE = 1000

KNOWN_CLAIMS = frozenset(c.claim_number for c in DEMO_CLAIMS)

DbSession = Annotated[Session, Depends(get_session)]


def _known_claim(claim_number: str) -> str:
    if claim_number not in KNOWN_CLAIMS:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, f"There's no claim {claim_number}. Choose another claim."
        )
    return claim_number


@router.get(
    "",
    response_model=list[DecisionOut],
    summary="Reviewer decisions, newest first (optionally for one claim)",
)
def list_decisions(
    session: DbSession,
    claim_number: Annotated[str | None, Query(max_length=32)] = None,
) -> list[DecisionOut]:
    statement = select(ReviewerDecision).order_by(
        ReviewerDecision.at.desc(), ReviewerDecision.id.desc()
    )
    if claim_number is not None:
        statement = statement.where(ReviewerDecision.claim_number == claim_number)
    rows = session.scalars(statement).all()
    return [DecisionOut.model_validate(r) for r in rows]


@router.post(
    "",
    response_model=DecisionOut,
    status_code=status.HTTP_201_CREATED,
    summary="Record a reviewer decision on a claim",
)
def create_decision(
    body: DecisionCreate,
    session: DbSession,
    user: Annotated[AuthenticatedUser, Depends(require_user)],
) -> DecisionOut:
    claim_number = _known_claim(body.claim_number)
    rationale = " ".join((body.rationale or "").split())
    if not rationale:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Write a rationale explaining the decision.",
        )
    if len(rationale) > _MAX_RATIONALE:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"Keep the rationale under {_MAX_RATIONALE} characters.",
        )

    decision = ReviewerDecision(
        claim_number=claim_number,
        action=body.action,
        rationale=rationale,
        reviewer=user.user_id,
        at=now(),
    )
    session.add(decision)
    session.commit()
    session.refresh(decision)
    return DecisionOut.model_validate(decision)
