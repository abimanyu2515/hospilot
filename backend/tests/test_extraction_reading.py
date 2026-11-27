"""Text layer reading, value normalization, and the rule-based reader."""

import pytest

from app.extraction.catalog import CATALOG, fields_for
from app.extraction.demo_pdf import write_pdf
from app.extraction.rules import read_field
from app.extraction.text import (
    DAMAGED_REASON,
    IMAGE_REASON,
    SCAN_REASON,
    PageText,
    Unreadable,
    read_text,
)
from app.extraction.values import appears_in, normalize, same
from app.models import DOCUMENT_KINDS


def spec(kind: str, key: str):
    return next(s for s in fields_for(kind) if s.key == key)


def test_reads_each_page_of_a_text_pdf():
    pdf = write_pdf([["Claim number: DEMO-0001"], ["Total billed: $145.00"]])

    text = read_text(pdf, "application/pdf")

    assert isinstance(text, PageText)
    assert len(text.pages) == 2
    assert "SYNTHETIC DEMO DOCUMENT" in text.pages[0]
    assert "DEMO-0001" in text.pages[0] and "$145.00" in text.pages[1]


@pytest.mark.parametrize(
    ("data", "content_type", "reason"),
    [
        (b"\x89PNG\r\n\x1a\n" + b"0" * 32, "image/png", IMAGE_REASON),
        (b"\xff\xd8\xff" + b"0" * 32, "image/jpeg", IMAGE_REASON),
        (b"%PDF-1.7\n" + b"0" * 64, "application/pdf", DAMAGED_REASON),
        (write_pdf([[]], header=None), "application/pdf", SCAN_REASON),
    ],
)
def test_flags_documents_without_readable_text(data, content_type, reason):
    result = read_text(data, content_type)

    assert isinstance(result, Unreadable)
    assert result.reason == reason


def test_catalog_covers_every_upload_kind():
    assert set(CATALOG) == set(DOCUMENT_KINDS)


@pytest.mark.parametrize(
    ("value_type", "raw", "expected"),
    [
        ("date", "09/14/2026", "2026-09-14"),
        ("date", "2026-9-4", "2026-09-04"),
        ("date", "Sep 14, 2026", "2026-09-14"),
        ("date", "September 14 2026", "2026-09-14"),
        ("date", "14 Sept. 2026", "2026-09-14"),
        ("date", "02/30/2026", None),
        ("money", "$18,420.00", "18420.00"),
        ("money", "USD 145", "145.00"),
        ("money", "1.005", None),
        ("icd10", "j06.9", "J06.9"),
        ("icd10", "hello", None),
        ("procedure", "99213", "99213"),
        ("procedure", "G0439", "G0439"),
        ("id", "syn-mbr-1001", "SYN-MBR-1001"),
        ("number", "030", "30"),
        ("text", "  Example   Family Clinic. ", "Example Family Clinic"),
        ("text", "   ", None),
    ],
)
def test_normalize(value_type, raw, expected):
    assert normalize(value_type, raw) == expected


def test_same_text_allows_containment_but_not_other_types():
    assert same("text", "Example Family Clinic", "example family clinic, suite 4")
    assert not same("date", "2026-09-14", "2026-09-15")
    assert not same("text", None, "x")


def test_appears_in_matches_differently_written_values():
    assert appears_in("date", "2026-09-14", "Date of service: Sep 14, 2026")
    assert appears_in("money", "145.00", "Total billed: $145.00")
    assert not appears_in("money", "145.00", "Total billed: $154.00")


def test_rules_read_labelled_values():
    pages = [
        "Provider: Example Family Clinic\nClaim no. DEMO-0001\nDOS 09/14/2026\n"
        "Diagnosis codes: J06.9, R05.9\nTotal charges: $1,145.00"
    ]

    assert [m.value for m in read_field(spec("bill", "provider_name"), pages)] == [
        "Example Family Clinic"
    ]
    assert read_field(spec("bill", "service_date"), pages)[0].value == "2026-09-14"
    codes = read_field(spec("bill", "diagnosis_codes"), pages)
    assert [m.value for m in codes] == ["J06.9", "R05.9"]
    assert codes[0].snippet == "Diagnosis codes: J06.9, R05.9"
    assert read_field(spec("bill", "billed_total"), pages)[0].value == "1145.00"


def test_rules_need_a_colon_for_free_text():
    # Prose that mentions "provider" isn't read as the provider's name.
    pages = ["Ask your provider about follow-up care."]

    assert read_field(spec("bill", "provider_name"), pages) == []


def test_rules_report_every_distinct_value_with_its_page():
    pages = ["Date of service: 09/22/2026", "Service date: 09/23/2026\nService date: 09/23/2026"]

    matches = read_field(spec("bill", "service_date"), pages)

    assert [(m.value, m.page) for m in matches] == [("2026-09-22", 1), ("2026-09-23", 2)]


def test_rules_ignore_label_without_a_valid_value():
    pages = ["Date of service: see attached", "Secondary diagnoses: none recorded"]

    assert read_field(spec("bill", "service_date"), pages) == []
    assert read_field(spec("discharge_summary", "other_diagnoses"), pages) == []
