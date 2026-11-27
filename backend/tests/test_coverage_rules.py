"""Rule evaluation: each rule type, each outcome, and no guessing past missing evidence."""

import pytest

from app.coverage.evidence import Candidate, Evidence, Fact, resolve
from app.coverage.policy import load_policy
from app.coverage.rules import evaluate, evaluate_rule

POLICY = load_policy()

_TYPES = {
    "service_date": ("Date of service", "date", False),
    "procedure_codes": ("Procedure codes", "procedure", True),
    "diagnosis_codes": ("Diagnosis codes", "icd10", True),
    "provider_name": ("Provider", "text", False),
    "billed_total": ("Total billed", "money", False),
    "member_reference": ("Member reference", "id", False),
    "coverage_start": ("Coverage start", "date", False),
    "network_status": ("Network status", "text", False),
}

BASE = {
    "service_date": ["2026-09-14"],
    "procedure_codes": ["99213"],
    "diagnosis_codes": ["J06.9"],
    "provider_name": ["Example Family Clinic"],
    "billed_total": ["145.00"],
    "member_reference": ["SYN-MBR-1001"],
    "coverage_start": ["2026-01-01"],
    "network_status": ["in_network"],
}


def doc(value, **extra):
    return Candidate(source="document", value=value, filename="bill.pdf", page=1, **extra)


def evidence(pending=0, **overrides) -> Evidence:
    """Every fact confirmed by a document unless overridden.

    An override is a list of values (each a confirmed document reading), a list of
    Candidates, or [] for a missing fact.
    """
    facts = {}
    for key, (label, value_type, multi) in _TYPES.items():
        spec = overrides.get(key, BASE[key])
        candidates = [c if isinstance(c, Candidate) else doc(c) for c in spec]
        facts[key] = resolve(Fact(key, label, value_type, multi, candidates))
    return Evidence("DEMO-TEST", facts, pending_documents=pending)


def check(rule_id, ev):
    return evaluate_rule(POLICY.rule(rule_id), POLICY, ev)


def test_clean_evidence_has_nothing_for_a_reviewer():
    results = evaluate(POLICY, evidence())

    assert {r.outcome for r in results} <= {"consistent", "not_applicable"}
    assert not any(r.needs_review for r in results)
    assert all(r.clause.quote for r in results)


# --- Coverage period ---------------------------------------------------------------


def test_service_before_coverage_start_is_a_possible_issue():
    r = check("coverage-period", evidence(coverage_start=["2026-10-01"]))

    assert r.outcome == "potential_issue" and r.needs_review
    assert "before the member's coverage start" in r.explanation


def test_service_outside_the_plan_year_is_a_possible_issue():
    r = check("coverage-period", evidence(service_date=["2027-01-04"]))

    assert r.outcome == "potential_issue" and "plan year" in r.explanation


# --- Waiting periods ---------------------------------------------------------------


def test_service_inside_the_general_waiting_period():
    r = check("general-waiting-period", evidence(coverage_start=["2026-09-01"]))

    assert r.outcome == "potential_issue"
    assert "13 days" in r.explanation and "30-day" in r.explanation


def test_injury_waives_the_waiting_period_but_a_reviewer_confirms_it():
    ev = evidence(coverage_start=["2026-09-01"], diagnosis_codes=["S61.411A"])

    r = check("general-waiting-period", ev)

    assert r.outcome == "consistent" and r.needs_review
    assert any("accidental" in u for u in r.uncertainty)


def test_specific_waiting_period_applies_only_to_listed_procedures():
    assert check("joint-surgery-waiting-period", evidence()).outcome == "not_applicable"

    r = check(
        "joint-surgery-waiting-period",
        evidence(procedure_codes=["29881"], coverage_start=["2026-08-01"],
                 service_date=["2026-10-19"]),
    )  # fmt: skip
    assert r.outcome == "potential_issue" and "12-month" in r.explanation


def test_specific_waiting_period_served():
    r = check(
        "joint-surgery-waiting-period",
        evidence(procedure_codes=["29881"], coverage_start=["2025-01-01"]),
    )

    assert r.outcome == "consistent"


# --- Exclusions --------------------------------------------------------------------


def test_listed_procedure_is_a_possible_exclusion():
    r = check("cosmetic-exclusion", evidence(procedure_codes=["15780"]))

    assert r.outcome == "potential_issue" and "15780" in r.explanation


def test_listed_diagnosis_prefix_is_a_possible_exclusion():
    r = check("cosmetic-exclusion", evidence(diagnosis_codes=["Z41.1"]))

    assert r.outcome == "potential_issue"


def test_conditional_exclusion_asks_for_information_instead_of_guessing():
    r = check("skin-lesion-exclusion", evidence(procedure_codes=["17000"]))

    assert r.outcome == "needs_information" and r.needs_review
    assert "cosmetic reasons" in r.explanation


# --- Network -----------------------------------------------------------------------


def test_out_of_network_names_the_emergency_exception():
    r = check(
        "provider-network",
        evidence(provider_name=["Example Urgent Care"], network_status=["out_of_network"]),
    )

    assert r.outcome == "potential_issue"
    assert any("emergency care" in u for u in r.uncertainty)


def test_provider_missing_from_the_directory_needs_information():
    r = check("provider-network", evidence(network_status=[]))

    assert r.outcome == "needs_information" and "provider directory" in r.explanation


# --- Sub-limits --------------------------------------------------------------------


def test_amount_above_the_sub_limit_is_a_possible_issue():
    r = check(
        "advanced-imaging-sub-limit",
        evidence(procedure_codes=["72148"], billed_total=["1280.00"]),
    )

    assert r.outcome == "potential_issue"
    assert r.explanation == (
        "Billed $1,280.00 is $280.00 above the $1,000.00 per-claim sub-limit for 72148."
    )


def test_amount_within_the_per_visit_sub_limit_notes_the_assumption():
    r = check(
        "physical-therapy-sub-limit",
        evidence(procedure_codes=["97110"], billed_total=["210.50"]),
    )

    assert r.outcome == "consistent" and r.needs_review
    assert any("one visit" in u for u in r.uncertainty)


def test_sub_limit_with_no_total_needs_information():
    r = check("advanced-imaging-sub-limit", evidence(procedure_codes=["72148"], billed_total=[]))

    assert r.outcome == "needs_information" and "total billed" in r.explanation


# --- Missing, conflicting and uncertain evidence ----------------------------------


@pytest.mark.parametrize("rule", [r.id for r in POLICY.rules])
def test_missing_evidence_is_never_consistent(rule):
    ev = evidence(
        service_date=[], procedure_codes=[], diagnosis_codes=[], provider_name=[],
        billed_total=[], coverage_start=[], network_status=[],
    )  # fmt: skip

    r = check(rule, ev)

    assert r.outcome == "needs_information" and r.needs_review


def test_conflicting_service_dates_stop_the_check():
    ev = evidence(service_date=[doc("2026-09-22"), Candidate("claim_form", "2026-09-23")])

    r = check("coverage-period", ev)

    assert r.outcome == "conflict" and r.needs_review
    assert "disagree on the date of service" in r.explanation


def test_claim_form_only_evidence_is_routed_with_an_uncertainty():
    ev = evidence(billed_total=[Candidate("claim_form", "1280.00")], procedure_codes=["72148"])

    r = check("advanced-imaging-sub-limit", ev)

    assert r.needs_review
    assert any(u.startswith("Total billed: Only on the claim form") for u in r.uncertainty)


def test_pending_documents_route_even_consistent_checks():
    r = check("coverage-period", evidence(pending=1))

    assert r.outcome == "consistent" and r.needs_review
    assert any("still being read" in u for u in r.uncertainty)


def test_not_applicable_checks_are_not_routed():
    r = check("advanced-imaging-sub-limit", evidence())

    assert r.outcome == "not_applicable" and not r.needs_review


def test_fingerprint_changes_with_the_evidence_only():
    a = check("coverage-period", evidence())
    b = check("coverage-period", evidence())
    c = check("coverage-period", evidence(service_date=["2026-09-15"]))

    assert a.fingerprint == b.fingerprint
    assert a.fingerprint != c.fingerprint


def test_results_never_use_decision_wording():
    ev = evidence(procedure_codes=["15780"], coverage_start=["2026-09-01"])
    for r in evaluate(POLICY, ev):
        text = " ".join([r.explanation, *r.uncertainty]).lower()
        for word in ("approved", "denied", "rejected", "is covered", "not covered"):
            assert word not in text
