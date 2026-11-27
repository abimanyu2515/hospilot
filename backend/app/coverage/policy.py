"""The sample policy's structured rules, loaded from `policies/*.json`.

Coverage checks use only the wording and rules in that file. Anything the file
doesn't express is out of scope for automation and is left to a reviewer.
"""

from datetime import date
from decimal import Decimal
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

POLICY_FILE = Path(__file__).parent / "policies" / "cc-demo-2026.json"


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)


class Plan(_Model):
    name: str
    number: str
    start: date
    end: date


class Clause(_Model):
    section: str
    title: str
    page: int = Field(ge=1)
    quote: str = Field(min_length=1)


class Enrollment(_Model):
    coverage_start: date


class _Rule(_Model):
    id: str = Field(pattern=r"^[a-z0-9-]{1,64}$")
    title: str
    clause: str


class CoveragePeriodRule(_Rule):
    type: Literal["coverage_period"]


class WaitingPeriodRule(_Rule):
    type: Literal["waiting_period"]
    days: int = Field(ge=1)
    # How the clause names the period, e.g. "30-day" or "12-month".
    period: str
    # Empty means the waiting period applies to every service.
    procedure_codes: tuple[str, ...] = ()
    # ICD-10 prefixes that waive the waiting period, e.g. "S" for injuries.
    waived_diagnosis_prefixes: tuple[str, ...] = ()
    waiver: str | None = None


class ExclusionRule(_Rule):
    type: Literal["exclusion"]
    procedure_codes: tuple[str, ...] = ()
    diagnosis_prefixes: tuple[str, ...] = ()
    # When set, the exclusion applies only under a condition the documents can't show,
    # so a match is reported as missing information, never as excluded.
    condition: str | None = None


class NetworkRule(_Rule):
    type: Literal["network"]
    exception: str | None = None


class SubLimitRule(_Rule):
    type: Literal["sub_limit"]
    procedure_codes: tuple[str, ...]
    limit: Decimal = Field(gt=0, decimal_places=2)
    per: Literal["claim", "visit"]


Rule = Annotated[
    CoveragePeriodRule | WaitingPeriodRule | ExclusionRule | NetworkRule | SubLimitRule,
    Field(discriminator="type"),
]


class Policy(BaseModel):
    model_config = ConfigDict(frozen=True)

    plan: Plan
    clauses: dict[str, Clause]
    enrollments: dict[str, Enrollment]
    network: dict[str, Literal["in_network", "out_of_network"]]
    rules: tuple[Rule, ...]

    @model_validator(mode="after")
    def _check_references(self) -> "Policy":
        ids = [r.id for r in self.rules]
        if len(ids) != len(set(ids)):
            raise ValueError("Rule ids must be unique.")
        for rule in self.rules:
            if rule.clause not in self.clauses:
                raise ValueError(f"Rule {rule.id} cites unknown clause {rule.clause}.")
        return self

    def rule(self, rule_id: str) -> Rule | None:
        return next((r for r in self.rules if r.id == rule_id), None)

    def network_status(self, provider: str) -> str | None:
        wanted = " ".join(provider.split()).casefold()
        for name, status in self.network.items():
            if name.casefold() == wanted:
                return status
        return None


@lru_cache
def load_policy(path: Path = POLICY_FILE) -> Policy:
    return Policy.model_validate_json(path.read_text(encoding="utf-8"))
