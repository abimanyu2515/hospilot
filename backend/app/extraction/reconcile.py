"""Cross-check the LLM against the document text and the rule-based reader.

An LLM value counts as *verified* only when its quote is really in the document and
the value is really in the quote. Confidence comes from that check and from whether
the two readers agree; anything short of "verified and agreed or unopposed" is marked
uncertain with a reason, and nothing is filled in when neither reader found a value.

Confidence bands match the UI (frontend/src/lib/demo/labels.ts): >= 0.90 high,
>= 0.75 medium, below that low.
"""

from dataclasses import dataclass

from app.extraction.catalog import FieldSpec
from app.extraction.llm import LLMField
from app.extraction.rules import RuleMatch
from app.extraction.values import appears_in, collapse, normalize, same

AGREED = 0.95
LLM_ONLY = 0.80
AMBIGUOUS = 0.50
DISAGREE = 0.50
RULES_ONLY = 0.60
UNTRACEABLE = 0.30

_SNIPPET_MAX = 300


@dataclass
class FieldResult:
    key: str
    position: int
    label: str
    value: str | None
    page: int | None
    snippet: str | None
    confidence: float
    state: str  # extracted | uncertain | not_found
    reason: str | None
    rule_value: str | None
    llm_value: str | None


@dataclass(frozen=True)
class _Reading:
    value: str  # normalized when possible, else as the model wrote it
    page: int | None
    quote: str | None
    verified: bool


def _locate(quote: str, pages: list[str], hint: int | None) -> int | None:
    """1-based page whose text contains the quote (whitespace and case ignored)."""
    needle = collapse(quote).casefold()
    if not needle:
        return None
    order = list(range(1, len(pages) + 1))
    if hint and 1 <= hint <= len(pages):
        order.remove(hint)
        order.insert(0, hint)
    for number in order:
        if needle in collapse(pages[number - 1]).casefold():
            return number
    return None


def _read_llm(spec: FieldSpec, item: LLMField, pages: list[str]) -> _Reading | None:
    if item.value is None or not str(item.value).strip():
        return None
    raw = collapse(str(item.value))
    value = normalize(spec.type, raw)
    page = _locate(item.quote, pages, item.page) if item.quote else None
    verified = (
        value is not None and page is not None and appears_in(spec.type, value, item.quote or "")
    )
    return _Reading(value or raw, page if page else item.page, item.quote, verified)


def _snippet(text: str | None) -> str | None:
    return collapse(text)[:_SNIPPET_MAX] if text else None


def _not_found(spec: FieldSpec) -> FieldResult:
    return FieldResult(
        spec.key, 0, spec.label, None, None, None, 0.0, "not_found",
        "Not found in this document.", None, None,
    )  # fmt: skip


def _judge(
    spec: FieldSpec,
    position: int,
    rule: RuleMatch | None,
    llm: _Reading | None,
    ambiguous_with: list[str] | None = None,
) -> FieldResult:
    rule_value = rule.value if rule else None
    llm_value = llm.value if llm else None

    def result(value, page, snippet, confidence, reason=None):
        state = "extracted" if confidence >= 0.75 and reason is None else "uncertain"
        return FieldResult(
            spec.key, position, spec.label, value, page, _snippet(snippet), confidence, state,
            reason, rule_value, llm_value,
        )  # fmt: skip

    if ambiguous_with:
        values = ", ".join(ambiguous_with)
        chosen = llm if llm and llm.verified else None
        return result(
            chosen.value if chosen else rule_value,
            chosen.page if chosen else rule.page if rule else None,
            chosen.quote if chosen else rule.snippet if rule else None,
            AMBIGUOUS,
            f"The document gives more than one value ({values}). Check which one applies.",
        )

    if llm and llm.verified:
        if rule is None:
            return result(llm.value, llm.page, llm.quote, LLM_ONLY)
        if same(spec.type, llm.value, rule.value):
            return result(llm.value, llm.page, llm.quote, AGREED)
        return result(
            llm.value, llm.page, llm.quote, DISAGREE,
            f"The two automated readers disagree: the AI read {llm.value}, the pattern match "
            f"read {rule.value} (p. {rule.page}). Check the source.",
        )  # fmt: skip

    if rule is not None and llm is not None and same(spec.type, llm.value, rule.value):
        # Same value; the AI's quote was off but the rule's line traces it.
        return result(rule.value, rule.page, rule.snippet, LLM_ONLY)

    if rule is not None:
        reason = (
            "Only the pattern match found this value. Check it against the source."
            if llm is None
            else f"Only the pattern match could trace this value to the text; the AI read "
            f"{llm.value}, which couldn't be found in the document. Check the source."
        )
        return result(rule.value, rule.page, rule.snippet, RULES_ONLY, reason)

    if llm is not None:
        return result(
            llm.value, llm.page, llm.quote, UNTRACEABLE,
            "The AI's quote for this value isn't in the document text, so it can't be traced "
            "to the source. Check the document before using it.",
        )  # fmt: skip

    return _not_found(spec)


def reconcile(
    spec: FieldSpec, rules: list[RuleMatch], llm_items: list[LLMField], pages: list[str]
) -> list[FieldResult]:
    readings = [r for item in llm_items if (r := _read_llm(spec, item, pages))]

    if not spec.multi:
        # Prefer a verified LLM reading; several distinct rule values means the document
        # itself is ambiguous.
        llm = next((r for r in readings if r.verified), readings[0] if readings else None)
        ambiguous = [m.value for m in rules] if len(rules) > 1 else None
        rule = rules[0] if rules else None
        if rule and llm and llm.verified and not ambiguous:
            rule = next((m for m in rules if same(spec.type, m.value, llm.value)), rule)
        return [_judge(spec, 0, rule, llm, ambiguous)]

    # Lists (diagnosis codes...): one result per distinct value from either reader.
    results: list[FieldResult] = []
    used_rules: set[int] = set()
    seen: list[str] = []
    for reading in readings:
        if any(same(spec.type, reading.value, s) for s in seen):
            continue
        seen.append(reading.value)
        index = next(
            (i for i, m in enumerate(rules) if same(spec.type, m.value, reading.value)), None
        )
        rule = rules[index] if index is not None else None
        if index is not None:
            used_rules.add(index)
        results.append(_judge(spec, len(results), rule, reading))
    for i, rule in enumerate(rules):
        if i not in used_rules and not any(same(spec.type, rule.value, s) for s in seen):
            seen.append(rule.value)
            results.append(_judge(spec, len(results), rule, None))
    return results or [_not_found(spec)]
