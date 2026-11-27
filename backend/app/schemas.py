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
