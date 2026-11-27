"""Policy coverage checks for a claim, and reviewer acknowledgements of them.

Checks are worked out on every request from the configured policy and the claim's
current evidence, so they always reflect the latest extraction and reviews. They never
approve or deny a claim; only the reviewer decision does that.
"""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_user
from app.coverage.evidence import Candidate, Fact, gather_evidence
from app.coverage.policy import Policy, load_policy
from app.coverage.rules import CheckResult, evaluate
from app.db import get_session
from app.extraction.service import now
from app.models import CoverageCheckReview
from app.routers.claims import DEMO_CLAIMS
from app.routers.documents import ClaimNumber
from app.schemas import (
    CheckReviewIn,
    CheckReviewOut,
    ClauseOut,
    CoverageCheckOut,
    CoverageChecksResponse,
    EvidenceCandidateOut,
    EvidenceFactOut,
    PolicyRefOut,
)

router = APIRouter(prefix="/claims/{claim_number}/coverage-checks", tags=["coverage"])

DbSession = Annotated[Session, Depends(get_session)]
RuleId = Annotated[str, Path(max_length=64)]
_MAX_NOTE = 500
NOTICE = (
    "Automated checks against the plan's configured rules. They point a reviewer to what "
    "matters. They don't decide coverage."
)


def _candidate(c: Candidate) -> EvidenceCandidateOut:
    return EvidenceCandidateOut(
        source=c.source,
        value=c.value,
        uncertain=c.uncertain,
        reason=c.reason,
        document_id=c.document_id,
        filename=c.filename,
        document_kind=c.document_kind,
        page=c.page,
        snippet=c.snippet,
        confidence=c.confidence,
        field_id=c.field_id,
        field_state=c.field_state,
        review=c.review,
    )


def _fact(f: Fact) -> EvidenceFactOut:
    return EvidenceFactOut(
        key=f.key,
        label=f.label,
        status=f.status,
        values=list(f.values),
        note=f.note,
        candidates=[_candidate(c) for c in f.candidates],
    )


def _check(result: CheckResult, review: CoverageCheckReview | None) -> CoverageCheckOut:
    review_out = None
    if review is not None:
        review_out = CheckReviewOut(
            note=review.note,
            reviewed_by=review.reviewed_by,
            reviewed_at=review.reviewed_at,
            stale=review.evidence_fingerprint != result.fingerprint,
        )
    if not result.needs_review:
        routing = "none"
    elif review_out is not None and not review_out.stale:
        routing = "reviewed"
    else:
        routing = "needs_review"
    return CoverageCheckOut(
        rule_id=result.rule.id,
        type=result.rule.type,
        title=result.rule.title,
        outcome=result.outcome,
        explanation=result.explanation,
        clause=ClauseOut(id=result.rule.clause, **result.clause.model_dump()),
        evidence=[_fact(f) for f in result.facts],
        uncertainty=result.uncertainty,
        needs_review=result.needs_review,
        routing=routing,
        review=review_out,
    )


def _run(session: Session, claim_number: str) -> tuple[Policy, list[str], int, list[CheckResult]]:
    claim = next(c for c in DEMO_CLAIMS if c.claim_number == claim_number)
    policy = load_policy()
    evidence = gather_evidence(session, claim, policy)
    notes = []
    if evidence.unread_documents:
        names = ", ".join(evidence.unread_documents)
        notes.append(
            f"These uploads couldn't be read, so the checks don't use them: {names}. "
            "Read them again from the extracted information section."
        )
    return policy, notes, evidence.pending_documents, evaluate(policy, evidence)


def _reviews(session: Session, claim_number: str) -> dict[str, CoverageCheckReview]:
    rows = session.scalars(
        select(CoverageCheckReview).where(CoverageCheckReview.claim_number == claim_number)
    ).all()
    return {r.rule_id: r for r in rows}


@router.get(
    "",
    response_model=CoverageChecksResponse,
    summary="Coverage checks of a claim against the configured policy",
)
def list_coverage_checks(claim_number: ClaimNumber, session: DbSession) -> CoverageChecksResponse:
    policy, notes, pending, results = _run(session, claim_number)
    reviews = _reviews(session, claim_number)
    checks = [_check(r, reviews.get(r.rule.id)) for r in results]
    return CoverageChecksResponse(
        claim_number=claim_number,
        policy=PolicyRefOut(name=policy.plan.name, number=policy.plan.number),
        checks=checks,
        total=len(checks),
        needs_review=sum(1 for c in checks if c.routing == "needs_review"),
        pending_documents=pending,
        notes=notes,
        notice=NOTICE,
    )


def _result_for(session: Session, claim_number: str, rule_id: str) -> CheckResult:
    if load_policy().rule(rule_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That check isn't on this claim.")
    _, _, _, results = _run(session, claim_number)
    return next(r for r in results if r.rule.id == rule_id)


@router.put(
    "/{rule_id}/review",
    response_model=CoverageCheckOut,
    summary="Mark a coverage check as reviewed, with a note",
)
def review_check(
    claim_number: ClaimNumber,
    rule_id: RuleId,
    body: CheckReviewIn,
    session: DbSession,
    user: Annotated[AuthenticatedUser, Depends(require_user)],
) -> CoverageCheckOut:
    result = _result_for(session, claim_number, rule_id)
    note = " ".join((body.note or "").split())
    if not note:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Add a note saying what you checked, then save.",
        )
    if len(note) > _MAX_NOTE:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"Keep the note under {_MAX_NOTE} characters.",
        )

    review = _reviews(session, claim_number).get(rule_id)
    if review is None:
        review = CoverageCheckReview(claim_number=claim_number, rule_id=rule_id)
        session.add(review)
    review.evidence_fingerprint = result.fingerprint
    review.note = note
    review.reviewed_by = user.user_id
    review.reviewed_at = now()
    session.commit()
    session.refresh(review)
    return _check(result, review)


@router.delete(
    "/{rule_id}/review",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove the review of a coverage check",
)
def clear_review(claim_number: ClaimNumber, rule_id: RuleId, session: DbSession) -> Response:
    if load_policy().rule(rule_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That check isn't on this claim.")
    review = _reviews(session, claim_number).get(rule_id)
    if review is not None:
        session.delete(review)
        session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
