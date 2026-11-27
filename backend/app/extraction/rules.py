"""Deterministic reader: label-anchored patterns, e.g. "Date of service: 09/14/2026".

It only reports values written next to a known label, so it misses things, but what
it finds is always traceable to an exact line.
"""

import re
from dataclasses import dataclass

from app.extraction.catalog import FieldSpec
from app.extraction.values import compiled, find_all, normalize

_SNIPPET_MAX = 200


@dataclass(frozen=True)
class RuleMatch:
    value: str
    page: int  # 1-based
    snippet: str


def _label_pattern(spec: FieldSpec) -> re.Pattern[str]:
    labels = sorted(spec.labels, key=len, reverse=True)
    alternation = "|".join(re.escape(label).replace(r"\ ", r"[ \t]+") for label in labels)
    # Free text needs an explicit "Label:" so prose mentioning the word isn't read as a value.
    separator = r"[ \t]*[:#][ \t]*" if spec.type == "text" else r"[ \t]*[:#\-]?[ \t]*"
    return re.compile(rf"(?<![A-Za-z])(?:{alternation})(?![A-Za-z]){separator}", re.IGNORECASE)


_LABELS: dict[str, re.Pattern[str]] = {}


def _line_at(text: str, index: int) -> str:
    start = text.rfind("\n", 0, index) + 1
    end = text.find("\n", index)
    line = text[start : end if end != -1 else len(text)].strip()
    return line[:_SNIPPET_MAX]


def _rest_of_line(text: str, index: int) -> str:
    end = text.find("\n", index)
    return text[index : end if end != -1 else len(text)]


def read_field(spec: FieldSpec, pages: list[str]) -> list[RuleMatch]:
    """All values found for one field, in document order, duplicates removed."""
    pattern = _LABELS.setdefault(f"{spec.key}:{spec.type}:{spec.labels}", _label_pattern(spec))
    matches: list[RuleMatch] = []
    seen: set[str] = set()
    for page_number, text in enumerate(pages, start=1):
        for label in pattern.finditer(text):
            after = label.end()
            if spec.multi:
                values = [v for v, _, _ in find_all(spec.type, _rest_of_line(text, after))]
            elif spec.type == "text":
                values = [normalize("text", _rest_of_line(text, after))]
            else:
                m = compiled(spec.type).match(text, after)
                values = [normalize(spec.type, m.group(0)) if m else None]
            for value in values:
                if value is None or value in seen:
                    continue
                seen.add(value)
                matches.append(RuleMatch(value, page_number, _line_at(text, label.start())))
    return matches
