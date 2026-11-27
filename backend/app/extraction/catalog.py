"""Which fields are read from each kind of document."""

from dataclasses import dataclass
from typing import Literal

ValueType = Literal["id", "date", "money", "icd10", "procedure", "number", "text"]


@dataclass(frozen=True)
class FieldSpec:
    key: str
    label: str
    type: ValueType
    # Labels as they appear on documents, matched case-insensitively.
    labels: tuple[str, ...]
    multi: bool = False
    # One line for the LLM about what belongs in this field.
    hint: str = ""


_CLAIM_NUMBER = FieldSpec(
    "claim_number",
    "Claim number",
    "id",
    ("claim number", "claim no", "claim #", "claim id"),
    hint="The claim number or claim ID.",
)
_MEMBER = FieldSpec(
    "member_reference",
    "Patient / member reference",
    "id",
    (
        "member reference",
        "member id",
        "member no",
        "subscriber id",
        "patient reference",
        "patient id",
    ),
    hint="The patient's or member's identifier (not their name).",
)


def _provider(hint: str) -> FieldSpec:
    return FieldSpec(
        "provider_name",
        "Provider",
        "text",
        ("billing provider", "provider name", "rendering provider", "facility", "provider"),
        hint=hint,
    )


CATALOG: dict[str, tuple[FieldSpec, ...]] = {
    "bill": (
        _CLAIM_NUMBER,
        _MEMBER,
        _provider("The provider or facility that issued the bill."),
        FieldSpec(
            "statement_date",
            "Statement date",
            "date",
            ("statement date", "bill date", "invoice date"),
            hint="The date the bill was issued.",
        ),
        FieldSpec(
            "service_date",
            "Date of service",
            "date",
            ("date of service", "service date", "dos"),
            hint="The date the care was provided.",
        ),
        FieldSpec(
            "diagnosis_codes",
            "Diagnosis codes",
            "icd10",
            ("diagnosis codes", "diagnosis code", "diagnoses", "diagnosis", "icd-10", "dx"),
            multi=True,
            hint="ICD-10-CM diagnosis codes, one entry per code.",
        ),
        FieldSpec(
            "procedure_codes",
            "Procedure codes",
            "procedure",
            ("procedure codes", "procedure code", "cpt/hcpcs", "cpt", "hcpcs"),
            multi=True,
            hint="CPT or HCPCS procedure codes, one entry per code.",
        ),
        FieldSpec(
            "billed_total",
            "Total billed",
            "money",
            ("total billed", "total charges", "billed amount", "amount due", "balance due"),
            hint="The total amount billed, as a number with cents.",
        ),
    ),
    "discharge_summary": (
        _CLAIM_NUMBER,
        _MEMBER,
        _provider("The hospital or facility."),
        FieldSpec(
            "admission_date",
            "Admission date",
            "date",
            ("date of admission", "admission date", "admitted"),
        ),
        FieldSpec(
            "discharge_date",
            "Discharge date",
            "date",
            ("date of discharge", "discharge date", "discharged"),
        ),
        FieldSpec(
            "attending_provider",
            "Attending provider",
            "text",
            ("attending physician", "attending provider", "attending"),
            hint="The attending physician's name as written.",
        ),
        FieldSpec(
            "primary_diagnosis",
            "Primary diagnosis",
            "icd10",
            ("principal diagnosis", "primary diagnosis"),
            hint="The ICD-10-CM code of the principal diagnosis.",
        ),
        FieldSpec(
            "other_diagnoses",
            "Other diagnoses",
            "icd10",
            ("secondary diagnoses", "other diagnoses", "additional diagnoses"),
            multi=True,
            hint="ICD-10-CM codes of secondary diagnoses, one entry per code.",
        ),
        FieldSpec(
            "procedures",
            "Procedures",
            "procedure",
            ("procedures performed", "procedure codes", "procedures"),
            multi=True,
            hint="CPT or HCPCS codes of procedures performed, one entry per code.",
        ),
    ),
    "prescription": (
        _CLAIM_NUMBER,
        _MEMBER,
        FieldSpec(
            "prescription_date",
            "Prescription date",
            "date",
            ("date written", "prescription date", "date prescribed"),
        ),
        FieldSpec(
            "prescriber",
            "Prescriber",
            "text",
            ("prescribing provider", "prescribed by", "prescriber"),
            hint="The prescriber's name as written.",
        ),
        FieldSpec("medication", "Medication", "text", ("medication", "drug")),
        FieldSpec("strength", "Strength", "text", ("strength", "dosage", "dose")),
        FieldSpec("quantity", "Quantity", "number", ("quantity", "qty", "dispense")),
        FieldSpec("refills", "Refills", "number", ("refills",)),
        FieldSpec(
            "diagnosis_code",
            "Diagnosis code",
            "icd10",
            ("diagnosis code", "diagnosis", "dx"),
            hint="The ICD-10-CM code the prescription is for.",
        ),
    ),
    "policy": (
        _MEMBER,
        FieldSpec("plan_name", "Plan name", "text", ("plan name",)),
        FieldSpec(
            "policy_number",
            "Policy number",
            "id",
            ("policy number", "policy no", "policy #", "policy id"),
        ),
        FieldSpec(
            "effective_date",
            "Effective date",
            "date",
            ("coverage start", "effective date", "effective from"),
            hint="The date coverage starts.",
        ),
        FieldSpec(
            "end_date",
            "End date",
            "date",
            ("termination date", "expiration date", "coverage end", "end date"),
            hint="The date coverage ends.",
        ),
    ),
}


def fields_for(kind: str) -> tuple[FieldSpec, ...]:
    return CATALOG[kind]
