"""Evaluate the policy's configured rules against a claim's evidence.

Pure functions: the same policy and evidence always give the same results. A check
reports what the plan's rules say about the evidence; it never approves or denies a
claim. When a fact it needs is missing or in conflict, the check says so instead of
falling back to a default, and anything ambiguous or potentially adverse is routed to
a reviewer.
"""

import hashlib
import json
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal

from app.coverage.evidence import Evidence, Fact
from app.coverage.policy import (
    Clause,
    CoveragePeriodRule,
    ExclusionRule,
    NetworkRule,
    Policy,
    Rule,
    SubLimitRule,
    WaitingPeriodRule,
)

# Outcomes a reviewer has to look at, whatever the uncertainty.
ROUTED_OUTCOMES = ("potential_issue", "needs_information", "conflict")


@dataclass
class CheckResult:
    rule: Rule
    clause: Clause
    outcome: str  # consistent | potential_issue | needs_information | conflict | not_applicable
    explanation: str
    facts: list[Fact]
    uncertainty: list[str] = field(default_factory=list)
    needs_review: bool = False
    fingerprint: str = ""


@dataclass
class _Verdict:
    outcome: str
    explanation: str
    facts: list[Fact]
    extra_uncertainty: list[str] = field(default_factory=list)


def fmt_date(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f"{d:%b} {d.day}, {d.year}"


def fmt_money(amount: Decimal) -> str:
    return f"${amount:,.2f}"


def _blocked(facts: list[Fact]) -> _Verdict | None:
    """A conflict or missing fact stops the check: never guess around it."""
    for f in facts:
        if f.status == "conflict":
            return _Verdict(
                "conflict",
                f"The sources disagree on the {f.label.lower()}, so this check can't be "
                "worked out until a reviewer settles it.",
                facts,
            )
    for f in facts:
        if f.status == "missing":
            return _Verdict(
                "needs_information",
                f"The {f.label.lower()} is missing, so this check can't be worked out.",
                facts,
            )
    return None


def _days_between(start_iso: str, end_iso: str) -> int:
    return (date.fromisoformat(end_iso) - date.fromisoformat(start_iso)).days


def _coverage_period(rule: CoveragePeriodRule, ev: Evidence, policy: Policy) -> _Verdict:
    facts = [ev.facts["service_date"], ev.facts["coverage_start"]]
    if blocked := _blocked(facts):
        return blocked
    service, start = facts[0].value or "", facts[1].value or ""
    plan = policy.plan
    if service < start:
        return _Verdict(
            "potential_issue",
            f"The date of service, {fmt_date(service)}, is before the member's coverage "
            f"start, {fmt_date(start)}.",
            facts,
        )
    if service < plan.start.isoformat() or service > plan.end.isoformat():
        return _Verdict(
            "potential_issue",
            f"The date of service, {fmt_date(service)}, is outside the plan year "
            f"({fmt_date(plan.start.isoformat())} to {fmt_date(plan.end.isoformat())}).",
            facts,
        )
    end = fmt_date(plan.end.isoformat())
    return _Verdict(
        "consistent",
        f"The date of service, {fmt_date(service)}, is inside the coverage period "
        f"({fmt_date(max(start, plan.start.isoformat()))} to {end}).",
        facts,
    )


def _matching(fact: Fact, codes: tuple[str, ...]) -> list[str]:
    return [v for v in fact.values if v in codes]


def _waiting_period(rule: WaitingPeriodRule, ev: Evidence, policy: Policy) -> _Verdict:
    facts: list[Fact] = []
    if rule.procedure_codes:
        procedures = ev.facts["procedure_codes"]
        facts.append(procedures)
        if blocked := _blocked(facts):
            return blocked
        if not _matching(procedures, rule.procedure_codes):
            return _Verdict(
                "not_applicable",
                f"None of the claim's procedure codes ({', '.join(procedures.values)}) has "
                "this waiting period.",
                facts,
            )
    facts += [ev.facts["service_date"], ev.facts["coverage_start"]]
    if blocked := _blocked(facts):
        return blocked
    start = ev.facts["coverage_start"].value or ""
    days = _days_between(start, ev.facts["service_date"].value or "")
    if days < 0:
        return _Verdict(
            "not_applicable",
            "The date of service is before the coverage start. The coverage period check "
            "covers this.",
            facts,
        )
    if days >= rule.days:
        return _Verdict(
            "consistent",
            f"The service was {days} days after the member's coverage start on "
            f"{fmt_date(start)}, after the {rule.period} waiting period.",
            facts,
        )

    inside = (
        f"The service was {days} days after the member's coverage start on "
        f"{fmt_date(start)}, inside the {rule.period} waiting period"
    )
    if rule.waived_diagnosis_prefixes:
        diagnoses = ev.facts["diagnosis_codes"]
        facts.append(diagnoses)
        if blocked := _blocked(facts):
            return blocked
        waived = [d for d in diagnoses.values if d.startswith(rule.waived_diagnosis_prefixes)]
        if waived:
            return _Verdict(
                "consistent",
                f"{inside}, but diagnosis {', '.join(waived)} is an injury code, and the "
                f"clause exempts {rule.waiver or 'this'}.",
                facts,
                [
                    f"The documents don't say whether the injury was accidental, which the "
                    f"{rule.waiver or 'exemption'} exemption needs. A reviewer has to judge it."
                ],
            )
    return _Verdict("potential_issue", f"{inside}.", facts)


def _exclusion(rule: ExclusionRule, ev: Evidence, policy: Policy) -> _Verdict:
    facts: list[Fact] = []
    if rule.procedure_codes:
        facts.append(ev.facts["procedure_codes"])
    if rule.diagnosis_prefixes:
        facts.append(ev.facts["diagnosis_codes"])
    if blocked := _blocked(facts):
        return blocked
    procedures = _matching(ev.facts["procedure_codes"], rule.procedure_codes)
    diagnoses = [
        d for d in ev.facts["diagnosis_codes"].values if d.startswith(rule.diagnosis_prefixes)
    ] if rule.diagnosis_prefixes else []  # fmt: skip
    matched = [f"procedure {c}" for c in procedures] + [f"diagnosis {c}" for c in diagnoses]
    if not matched:
        codes = "; ".join(", ".join(f.values) for f in facts)
        return _Verdict(
            "consistent", f"None of the claim's codes ({codes}) is on this exclusion list.", facts
        )
    listed = " and ".join(matched)
    if rule.condition:
        return _Verdict(
            "needs_information",
            f"The clause excludes {listed} only {rule.condition}, and the documents don't "
            "say why it was done.",
            facts,
            ["Whether the exclusion applies depends on the reason for the service, which a "
             "reviewer has to judge from the clinical record."],
        )  # fmt: skip
    return _Verdict("potential_issue", f"The claim includes {listed}, which is on this "
                    "exclusion list.", facts)  # fmt: skip


def _network(rule: NetworkRule, ev: Evidence, policy: Policy) -> _Verdict:
    provider, network = ev.facts["provider_name"], ev.facts["network_status"]
    facts = [provider, network]
    if blocked := _blocked([provider]):
        return blocked
    if network.status == "missing":
        return _Verdict(
            "needs_information",
            f"{provider.value} isn't in the plan's provider directory, so its network status "
            "is unknown.",
            facts,
        )
    if network.value == "in_network":
        return _Verdict(
            "consistent", f"{provider.value} is in network in the plan's provider directory.",
            facts,
        )  # fmt: skip
    extra = []
    if rule.exception:
        extra.append(
            f"The clause makes an exception for {rule.exception}. The documents don't say "
            f"whether this was {rule.exception}, so a reviewer has to check."
        )
    return _Verdict(
        "potential_issue",
        f"{provider.value} is out of network in the plan's provider directory.",
        facts,
        extra,
    )


def _sub_limit(rule: SubLimitRule, ev: Evidence, policy: Policy) -> _Verdict:
    procedures = ev.facts["procedure_codes"]
    facts = [procedures]
    if blocked := _blocked(facts):
        return blocked
    matched = _matching(procedures, rule.procedure_codes)
    if not matched:
        return _Verdict(
            "not_applicable",
            f"None of the claim's procedure codes ({', '.join(procedures.values)}) has this "
            "sub-limit.",
            facts,
        )
    total = ev.facts["billed_total"]
    facts.append(total)
    if blocked := _blocked(facts):
        return blocked
    amount = Decimal(total.value or "0")
    per = "per-claim" if rule.per == "claim" else "per-visit"
    extra = []
    if rule.per == "visit":
        extra.append("The sub-limit is per visit. This check assumes the claim is for one visit.")
    codes = ", ".join(matched)
    if amount > rule.limit:
        return _Verdict(
            "potential_issue",
            f"Billed {fmt_money(amount)} is {fmt_money(amount - rule.limit)} above the "
            f"{fmt_money(rule.limit)} {per} sub-limit for {codes}.",
            facts,
            extra,
        )
    return _Verdict(
        "consistent",
        f"Billed {fmt_money(amount)} is within the {fmt_money(rule.limit)} {per} sub-limit "
        f"for {codes}.",
        facts,
        extra,
    )


_EVALUATORS = {
    "coverage_period": _coverage_period,
    "waiting_period": _waiting_period,
    "exclusion": _exclusion,
    "network": _network,
    "sub_limit": _sub_limit,
}


def _uncertainty(verdict: _Verdict, ev: Evidence) -> list[str]:
    lines: list[str] = []
    for f in verdict.facts:
        if f.status in ("uncertain", "unconfirmed") and f.note:
            lines.append(f"{f.label}: {f.note}")
    lines += verdict.extra_uncertainty
    if ev.pending_documents:
        noun = "document is" if ev.pending_documents == 1 else "documents are"
        lines.append(
            f"{ev.pending_documents} uploaded {noun} still being read. This result may change."
        )
    return lines


def fingerprint(rule_id: str, outcome: str, facts: list[Fact], pending: int) -> str:
    """Changes whenever the evidence a check relied on changes."""
    payload = [
        rule_id,
        outcome,
        pending,
        [
            [
                f.key,
                f.status,
                list(f.values),
                sorted([c.source, c.value, str(c.field_id), c.review or ""] for c in f.candidates),
            ]
            for f in facts
        ],
    ]
    return hashlib.sha256(json.dumps(payload).encode()).hexdigest()[:32]


def evaluate_rule(rule: Rule, policy: Policy, ev: Evidence) -> CheckResult:
    verdict = _EVALUATORS[rule.type](rule, ev, policy)
    uncertainty = _uncertainty(verdict, ev)
    needs_review = verdict.outcome in ROUTED_OUTCOMES or (
        verdict.outcome == "consistent" and bool(uncertainty)
    )
    return CheckResult(
        rule=rule,
        clause=policy.clauses[rule.clause],
        outcome=verdict.outcome,
        explanation=verdict.explanation,
        facts=verdict.facts,
        uncertainty=uncertainty,
        needs_review=needs_review,
        fingerprint=fingerprint(rule.id, verdict.outcome, verdict.facts, ev.pending_documents),
    )


def evaluate(policy: Policy, ev: Evidence) -> list[CheckResult]:
    return [evaluate_rule(rule, policy, ev) for rule in policy.rules]
