from datetime import date
from decimal import Decimal

from fastapi import APIRouter

from app.schemas import ClaimSummary, DemoClaimsResponse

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
