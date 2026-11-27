"""Cross-checking the LLM against the document text and the rule-based reader."""

from app.extraction.catalog import fields_for
from app.extraction.llm import LLMField
from app.extraction.reconcile import (
    AGREED,
    AMBIGUOUS,
    DISAGREE,
    LLM_ONLY,
    RULES_ONLY,
    UNTRACEABLE,
    reconcile,
)
from app.extraction.rules import read_field

PAGES = [
    "Claim number: DEMO-0001\nDate of service: 09/14/2026\nDiagnosis codes: J06.9\n",
    "Notes: the visit was on Sep 14, 2026. Also coded R05.9 for cough.\n",
]


def spec(key: str, kind: str = "bill"):
    return next(s for s in fields_for(kind) if s.key == key)


def run(key, llm_items, pages=PAGES, kind="bill"):
    s = spec(key, kind)
    return reconcile(s, read_field(s, pages), llm_items, pages)


def test_agreement_is_high_confidence_with_the_llm_quote():
    [r] = run(
        "service_date",
        [
            LLMField(
                key="service_date", value="2026-09-14", page=1, quote="Date of service: 09/14/2026"
            )
        ],  # noqa: E501
    )

    assert (r.state, r.value, r.confidence, r.page) == ("extracted", "2026-09-14", AGREED, 1)
    assert r.snippet == "Date of service: 09/14/2026"
    assert r.reason is None


def test_quote_is_found_on_another_page_when_the_model_names_the_wrong_one():
    [r] = run(
        "service_date",
        [
            LLMField(
                key="service_date", value="2026-09-14", page=1, quote="visit was on Sep 14, 2026"
            )
        ],  # noqa: E501
    )

    assert r.page == 2 and r.state == "extracted"


def test_disagreement_is_uncertain_and_names_both_values():
    [r] = run(
        "service_date",
        [
            LLMField(
                key="service_date", value="2026-09-15", page=1, quote="Date of service: 09/14/2026"
            )
        ],  # noqa: E501
    )
    # The quote doesn't contain 09/15, so the LLM reading isn't verified.
    assert r.state == "uncertain" and r.value == "2026-09-14" and r.confidence == RULES_ONLY
    assert "2026-09-15" in r.reason


def test_verified_disagreement_keeps_both():
    pages = ["Date of service: 09/14/2026\nVisit date 09/15/2026\n"]
    [r] = run(
        "service_date",
        [LLMField(key="service_date", value="2026-09-15", page=1, quote="Visit date 09/15/2026")],
        pages,
    )

    assert (r.state, r.confidence, r.value, r.rule_value) == (
        "uncertain", DISAGREE, "2026-09-15", "2026-09-14",
    )  # fmt: skip
    assert "disagree" in r.reason


def test_quote_not_in_document_is_untraceable():
    [r] = run(
        "billed_total",
        [LLMField(key="billed_total", value="145.00", page=1, quote="Total billed: $145.00")],
    )

    assert (r.state, r.value, r.confidence) == ("uncertain", "145.00", UNTRACEABLE)
    assert "isn't in the document" in r.reason


def test_rules_only_is_uncertain():
    [r] = run("claim_number", [])

    assert (r.state, r.value, r.confidence) == ("uncertain", "DEMO-0001", RULES_ONLY)
    assert r.snippet == "Claim number: DEMO-0001"


def test_llm_only_verified_is_medium_confidence():
    pages = ["Billed to the plan: $145.00 for the visit"]
    [r] = run(
        "billed_total",
        [LLMField(key="billed_total", value="145", page=1, quote="Billed to the plan: $145.00")],
        pages,
    )

    assert (r.state, r.value, r.confidence) == ("extracted", "145.00", LLM_ONLY)


def test_nothing_found_is_not_found_with_no_value():
    [r] = run("billed_total", [LLMField(key="billed_total", value=None, quote=None)])

    assert (r.state, r.value, r.confidence) == ("not_found", None, 0.0)
    assert r.reason == "Not found in this document."


def test_several_rule_values_make_a_single_field_ambiguous():
    pages = ["Date of service: 09/22/2026\nService date: 09/23/2026"]
    [r] = run(
        "service_date",
        [
            LLMField(
                key="service_date", value="2026-09-22", page=1, quote="Date of service: 09/22/2026"
            )
        ],  # noqa: E501
        pages,
    )

    assert (r.state, r.confidence, r.value) == ("uncertain", AMBIGUOUS, "2026-09-22")
    assert "2026-09-22, 2026-09-23" in r.reason


def test_lists_merge_both_readers_one_row_per_value():
    results = run(
        "diagnosis_codes",
        [
            LLMField(key="diagnosis_codes", value="J06.9", page=1, quote="Diagnosis codes: J06.9"),
            LLMField(key="diagnosis_codes", value="R05.9", page=2, quote="coded R05.9 for cough"),
            LLMField(key="diagnosis_codes", value="j06.9", page=1, quote="Diagnosis codes: J06.9"),
        ],
    )

    assert [(r.position, r.value, r.confidence) for r in results] == [
        (0, "J06.9", AGREED),
        (1, "R05.9", LLM_ONLY),
    ]


def test_empty_list_is_one_not_found_row():
    [r] = run("procedure_codes", [])

    assert r.state == "not_found" and r.position == 0
