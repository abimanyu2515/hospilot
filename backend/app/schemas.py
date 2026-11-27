"""Typed request/response models for the public API."""

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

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
