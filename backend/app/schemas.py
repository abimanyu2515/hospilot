"""Typed request/response models for the public API."""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

ClaimStatus = Literal["received", "in_review", "needs_info", "approved", "denied"]
# Keep in sync with app.models.DOCUMENT_KINDS.
DocumentKind = Literal["bill", "discharge_summary", "prescription", "policy"]


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"
    service: str
    environment: str
    llm_configured: bool = Field(description="True when an LLM provider and model are set.")


class ReadinessResponse(BaseModel):
    status: Literal["ready", "not_ready"]
    database: bool = Field(description="Database accepted a connection and a query.")
    pgvector: bool = Field(description="The `vector` extension is installed.")
    migrations: bool = Field(description="Alembic migrations have been applied.")
    detail: str | None = None


class ClaimSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    claim_number: str = Field(examples=["DEMO-0001"])
    member_reference: str = Field(description="Pseudonymous synthetic member reference.")
    provider_name: str
    service_date: date
    procedure_code: str
    diagnosis_code: str
    billed_amount: Decimal = Field(decimal_places=2)
    currency: str = Field(min_length=3, max_length=3)
    status: ClaimStatus
    is_synthetic: Literal[True] = True


class DemoClaimsResponse(BaseModel):
    claims: list[ClaimSummary]
    total: int
    is_demo_data: Literal[True] = True
    notice: str


class ClaimDocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    claim_number: str
    kind: DocumentKind
    original_filename: str
    content_type: str
    size_bytes: int
    uploaded_by: str
    created_at: datetime


class ClaimDocumentsResponse(BaseModel):
    documents: list[ClaimDocumentOut]
    total: int


# --- Document extraction -----------------------------------------------------

# "not_started" is never stored: it means a document uploaded before extraction existed.
ExtractionStatus = Literal[
    "not_started", "queued", "running", "done", "unreadable", "not_configured", "failed"
]
FieldState = Literal["extracted", "uncertain", "not_found"]
FieldReview = Literal["corrected", "confirmed", "marked_uncertain"]
ReviewAction = Literal["correct", "confirm", "mark_uncertain", "clear"]


class ExtractedFieldOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    document_id: uuid.UUID
    field_key: str
    position: int
    label: str
    value: str | None = Field(description="What automation read. Never changed by a review.")
    page: int | None
    snippet: str | None = Field(description="The document text the value was read from.")
    confidence: float = Field(ge=0, le=1)
    state: FieldState
    reason: str | None = Field(description="Why the field is uncertain or missing.")
    rule_value: str | None
    llm_value: str | None
    review: FieldReview | None
    corrected_value: str | None
    review_note: str | None
    reviewed_by: str | None
    reviewed_at: datetime | None


class DocumentExtractionOut(BaseModel):
    document_id: uuid.UUID
    original_filename: str
    kind: DocumentKind
    status: ExtractionStatus
    detail: str | None
    page_count: int | None
    model: str | None
    started_at: datetime | None
    finished_at: datetime | None
    fields: list[ExtractedFieldOut]


class ClaimExtractionsResponse(BaseModel):
    extractions: list[DocumentExtractionOut]
    total: int


class FieldReviewIn(BaseModel):
    action: str = Field(description="One of: correct, confirm, mark_uncertain, clear")
    # Checked in the route, not here, so errors carry a readable `detail` string.
    value: str | None = None
    note: str | None = None


# --- Coverage checks -----------------------------------------------------------

# What a check found. None of these is a coverage decision.
CheckOutcome = Literal[
    "consistent", "potential_issue", "needs_information", "conflict", "not_applicable"
]
CheckRouting = Literal["needs_review", "reviewed", "none"]
RuleType = Literal["coverage_period", "waiting_period", "exclusion", "network", "sub_limit"]
EvidenceSource = Literal["document", "claim_form", "plan_record"]
EvidenceStatus = Literal["confirmed", "unconfirmed", "uncertain", "conflict", "missing"]


class EvidenceCandidateOut(BaseModel):
    source: EvidenceSource
    value: str = Field(description="Normalized: ISO dates, amounts with cents, codes in capitals.")
    uncertain: bool
    reason: str | None
    document_id: uuid.UUID | None = None
    filename: str | None = None
    document_kind: DocumentKind | None = None
    page: int | None = None
    snippet: str | None = None
    confidence: float | None = None
    field_id: uuid.UUID | None = None
    field_state: FieldState | None = None
    review: FieldReview | None = None


class EvidenceFactOut(BaseModel):
    key: str
    label: str
    status: EvidenceStatus
    values: list[str]
    note: str | None
    candidates: list[EvidenceCandidateOut]


class ClauseOut(BaseModel):
    id: str
    section: str
    title: str
    page: int
    quote: str = Field(description="Exact policy wording the check relies on.")


class CheckReviewOut(BaseModel):
    note: str
    reviewed_by: str
    reviewed_at: datetime
    stale: bool = Field(description="The evidence changed after this review.")


class CoverageCheckOut(BaseModel):
    rule_id: str
    type: RuleType
    title: str
    outcome: CheckOutcome
    explanation: str
    clause: ClauseOut
    evidence: list[EvidenceFactOut]
    uncertainty: list[str]
    needs_review: bool = Field(description="Ambiguous or potentially adverse: a person must look.")
    routing: CheckRouting
    review: CheckReviewOut | None


class PolicyRefOut(BaseModel):
    name: str
    number: str


class CoverageChecksResponse(BaseModel):
    claim_number: str
    policy: PolicyRefOut
    checks: list[CoverageCheckOut]
    total: int
    needs_review: int = Field(description="Checks waiting for a reviewer.")
    pending_documents: int
    notes: list[str] = Field(description="Things that limit every check, e.g. unread uploads.")
    notice: str


class CheckReviewIn(BaseModel):
    # Checked in the route, not here, so errors carry a readable `detail` string.
    note: str | None = None


# --- Reviewer decisions -------------------------------------------------------

DecisionAction = Literal["approve", "request_info", "reject"]


class DecisionCreate(BaseModel):
    claim_number: str = Field(max_length=32, examples=["DEMO-0001"])
    action: DecisionAction
    rationale: str = Field(
        description="Why the reviewer made the decision, citing the evidence or clause relied on.",
    )


class DecisionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    claim_number: str
    action: DecisionAction
    rationale: str
    # Clerk user id (`sub`) of the reviewer who made the decision.
    reviewer: str
    at: datetime
    origin: Literal["seed", "local"] = "local"


# --- Claim transactions ------------------------------------------------------

TransactionType = Literal["billed", "insurer_payment", "patient_responsibility", "adjustment"]
TransactionStatus = Literal["recorded", "estimated", "pending"]


class TransactionCreate(BaseModel):
    claim_number: str = Field(max_length=32, examples=["DEMO-0001"])
    transaction_type: TransactionType
    amount: Decimal = Field(
        ge=0, max_digits=12, decimal_places=2, description="Nonnegative amount with cents."
    )
    currency: str = Field(min_length=3, max_length=3, pattern=r"^[A-Z]{3}$", default="USD")
    status: TransactionStatus = "recorded"
    reference: str = Field(
        min_length=1,
        max_length=255,
        description="Source or reference, e.g. EOB number, payment reference, adjustment code.",
    )
    # ISO datetime the money movement occurred.
    occurred_at: datetime

    @field_validator("reference")
    @classmethod
    def require_reference(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Provide a source or reference.")
        return value


class TransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    claim_number: str
    transaction_type: TransactionType
    amount: Decimal
    currency: str
    status: TransactionStatus
    reference: str
    occurred_at: datetime
    # Clerk user id (`sub`) of the reviewer who posted it.
    posted_by: str | None
    created_at: datetime


class TransactionSummaryAmounts(BaseModel):
    recorded: Decimal | None
    estimated: Decimal | None
    pending: Decimal | None


class TransactionSummary(BaseModel):
    billed: TransactionSummaryAmounts
    approved: TransactionSummaryAmounts
    paid: TransactionSummaryAmounts
    outstanding: TransactionSummaryAmounts

    model_config = ConfigDict(from_attributes=True)


class TransactionListResponse(BaseModel):
    transactions: list[TransactionOut]
    total: int


class ClaimTransactionListResponse(TransactionListResponse):
    summary: TransactionSummary


# --- AI copilot chat ---------------------------------------------------------

ChatCitationKind = Literal[
    "document",
    "policy_clause",
    "claim_event",
    "claim_status",
    "automated_check",
    "reviewer_decision",
]
ChatMessageRole = Literal["user", "assistant"]


class ChatCitation(BaseModel):
    source_id: str
    kind: ChatCitationKind
    label: str
    excerpt: str | None = None
    document_id: str | None = None
    page: int | None = None
    locator: str | None = None
    rule_id: str | None = None


class ChatMessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    role: ChatMessageRole
    content: str
    citations: list[ChatCitation] = Field(default_factory=list)
    suggestions: list[str] = Field(default_factory=list)
    created_at: datetime


class ChatHistoryResponse(BaseModel):
    conversation_id: uuid.UUID | None
    messages: list[ChatMessageOut]
    total: int
    has_more: bool


class ChatQuestionIn(BaseModel):
    message: str
