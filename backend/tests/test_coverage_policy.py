"""The sample policy config loads, and every rule cites a real clause."""

import json

import pytest
from pydantic import ValidationError

from app.coverage.policy import POLICY_FILE, Policy, load_policy
from app.routers.claims import DEMO_CLAIMS


def test_sample_policy_loads():
    policy = load_policy()

    assert policy.plan.number == "CC-DEMO-2026"
    assert {r.type for r in policy.rules} == {
        "coverage_period",
        "waiting_period",
        "exclusion",
        "network",
        "sub_limit",
    }


def test_every_rule_cites_a_clause_with_exact_wording():
    policy = load_policy()

    for rule in policy.rules:
        clause = policy.clauses[rule.clause]
        assert clause.quote.strip() and clause.section and clause.page >= 1


def test_every_demo_claim_has_an_enrollment_and_a_directory_entry():
    policy = load_policy()

    for claim in DEMO_CLAIMS:
        assert claim.member_reference in policy.enrollments
        assert policy.network_status(claim.provider_name) is not None


def test_a_rule_citing_an_unknown_clause_is_rejected():
    data = json.loads(POLICY_FILE.read_text(encoding="utf-8"))
    data["rules"][0]["clause"] = "no-such-clause"

    with pytest.raises(ValidationError, match="unknown clause"):
        Policy.model_validate(data)


def test_duplicate_rule_ids_are_rejected():
    data = json.loads(POLICY_FILE.read_text(encoding="utf-8"))
    data["rules"].append(data["rules"][0])

    with pytest.raises(ValidationError, match="unique"):
        Policy.model_validate(data)
