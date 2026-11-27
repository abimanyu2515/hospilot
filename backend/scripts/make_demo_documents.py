"""Write the SYNTHETIC demo documents used to try extraction end to end.

    python scripts/make_demo_documents.py        # writes backend/demo-documents/

Every person, provider, plan, and number here is fictional and matches the in-memory
demo claims in app/routers/claims.py. Upload each file to the claim and type in its
name, e.g. DEMO-0001-bill.pdf -> claim DEMO-0001, type "Bill".
"""

import struct
import sys
import zlib
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.extraction.demo_pdf import write_pdf  # noqa: E402

OUT = Path(__file__).resolve().parents[1] / "demo-documents"

DOCUMENTS: dict[str, list[list[str]]] = {
    # Clean bill: every field is labelled, so both readers should agree.
    "DEMO-0001-bill.pdf": [
        [
            "Example Family Clinic - Itemized bill",
            "Provider: Example Family Clinic",
            "Claim number: DEMO-0001",
            "Member reference: SYN-MBR-1001",
            "Statement date: Sep 20, 2026",
            "Date of service: 09/14/2026",
            "Diagnosis codes: J06.9",
            "Procedure codes: 99213",
            "",
            "Line  Code   Description                         Amount",
            "1     99213  Office visit, established patient   $145.00",
            "",
            "Total billed: $145.00",
        ]
    ],
    "DEMO-0001-prescription.pdf": [
        [
            "Example Family Clinic - Prescription",
            "Claim number: DEMO-0001",
            "Member reference: SYN-MBR-1001",
            "Date written: 09/14/2026",
            "Prescriber: Dr. Sample Prescriber, MD",
            "Medication: Benzonatate capsules",
            "Strength: 100 mg",
            "Quantity: 30",
            "Refills: 0",
            "Diagnosis code: J06.9",
            "Directions: one capsule by mouth three times daily as needed for cough.",
        ]
    ],
    # Ambiguous bill: two different service dates and no total, so the extractor has
    # to flag the date as uncertain and the total as not found rather than guess.
    "DEMO-0002-bill-ambiguous.pdf": [
        [
            "Sample Imaging Center - Statement",
            "Provider: Sample Imaging Center",
            "Claim number: DEMO-0002",
            "Member reference: SYN-MBR-1002",
            "Date of service: 09/22/2026",
            "Diagnosis codes: M54.50",
            "Procedure codes: 72148",
            "",
            "MRI lumbar spine without contrast",
            "Service date: 09/23/2026 (see technologist note)",
            "Charges are itemized on a separate page that was not included.",
        ]
    ],
    "DEMO-0004-discharge-summary.pdf": [
        [
            "Example General Hospital - Discharge summary",
            "Facility: Example General Hospital",
            "Claim number: DEMO-0004",
            "Member reference: SYN-MBR-1004",
            "Date of admission: Aug 29, 2026",
            "Date of discharge: Sep 1, 2026",
            "Attending physician: Dr. Placeholder Surgeon",
            "",
            "Principal diagnosis: K35.80 Unspecified acute appendicitis",
            "Secondary diagnoses: none recorded",
        ],
        [
            "Procedures performed: 44970 (laparoscopic appendectomy, Aug 30, 2026)",
            "",
            "Hospital course: uncomplicated. Tolerating diet at discharge.",
            "Follow-up: surgical clinic in two weeks.",
        ],
    ],
    "DEMO-0004-bill.pdf": [
        [
            "Example General Hospital - Itemized bill",
            "Billing provider: Example General Hospital",
            "Claim number: DEMO-0004",
            "Member reference: SYN-MBR-1004",
            "Statement date: 2026-09-10",
            "Date of service: 08/30/2026",
            "Diagnosis codes: K35.80",
            "Procedure codes: 44970",
            "",
            "Room and board (3 days)                 $6,300.00",
            "Operating room services                 $8,120.00",
            "Anesthesia                              $2,400.00",
            "Pharmacy and supplies                   $1,600.00",
            "",
            "Total charges: $18,420.00",
        ]
    ],
    "DEMO-0004-policy.pdf": [
        [
            "ClearClaim Demo Health Plan - Certificate of coverage",
            "Plan name: ClearClaim Demo Health Plan",
            "Policy number: CC-DEMO-2026",
            "Member reference: SYN-MBR-1004",
            "Coverage start: January 1, 2026",
            "End date: December 31, 2026",
            "",
            "This certificate describes the fictional plan used in the ClearClaim demo.",
        ],
        [
            "Section 5.3 Outpatient and inpatient surgery",
            "Surgical procedures require prior authorization valid on the date of service,",
            "except emergency admissions, which must be reported within 48 hours.",
        ],
    ],
}


def _png(width: int = 8, height: int = 8) -> bytes:
    """A small grey PNG: a stand-in for a photo of a bill, which has no text layer."""

    def chunk(kind: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + kind
            + data
            + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)
        )

    raw = b"".join(b"\x00" + b"\xc8" * width for _ in range(height))
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">IIBBBBB", width, height, 8, 0, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(raw))
        + chunk(b"IEND", b"")
    )


def main() -> None:
    OUT.mkdir(exist_ok=True)
    for name, pages in DOCUMENTS.items():
        (OUT / name).write_bytes(write_pdf(pages))
    (OUT / "DEMO-0003-bill-photo.png").write_bytes(_png())
    print(f"Wrote {len(DOCUMENTS) + 1} synthetic documents to {OUT}")


if __name__ == "__main__":
    main()
