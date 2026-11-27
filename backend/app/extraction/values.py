"""Find and normalize typed values (dates, money, codes...) in document text.

Both readers share these, so "Sep 14, 2026" from the rules and "2026-09-14" from the
LLM compare equal, and an LLM value can be checked against its quote.
"""

import re
from datetime import date
from decimal import Decimal, InvalidOperation

from app.extraction.catalog import ValueType

_MONTHS = {
    name: i
    for i, names in enumerate(
        [
            ("jan", "january"),
            ("feb", "february"),
            ("mar", "march"),
            ("apr", "april"),
            ("may",),
            ("jun", "june"),
            ("jul", "july"),
            ("aug", "august"),
            ("sep", "sept", "september"),
            ("oct", "october"),
            ("nov", "november"),
            ("dec", "december"),
        ],
        start=1,
    )
    for name in names
}
_MONTH = r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"  # noqa: E501

# Patterns that never cross a line break, so a match stays inside one snippet.
PATTERNS: dict[ValueType, str] = {
    "date": (
        r"\d{4}-\d{1,2}-\d{1,2}"
        r"|\d{1,2}/\d{1,2}/\d{4}"
        rf"|{_MONTH}\.?[ \t]+\d{{1,2}},?[ \t]+\d{{4}}"
        rf"|\d{{1,2}}[ \t]+{_MONTH}\.?,?[ \t]+\d{{4}}"
    ),
    "money": r"(?:USD[ \t]*|\$[ \t]*)?\d{1,3}(?:,\d{3})+(?:\.\d{2})?|(?:USD[ \t]*|\$[ \t]*)?\d+\.\d{2}|(?:USD[ \t]*|\$[ \t]*)\d+",  # noqa: E501
    "icd10": r"\b[A-TV-Z]\d[0-9AB](?:\.[0-9A-TV-Z]{1,4})?\b",
    "procedure": r"\b(?:\d{4}[0-9FTU]|[A-V]\d{4})\b",
    "id": r"\b[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){2,31}\b",
    "number": r"\b\d{1,6}\b",
    "text": r"[^\r\n]*[^\s:#][^\r\n]*",
}
# Codes are written in capitals; everything else matches case-insensitively.
_FLAGS: dict[ValueType, int] = {"icd10": 0, "procedure": 0}


def compiled(value_type: ValueType) -> re.Pattern[str]:
    return _COMPILED[value_type]


_COMPILED = {t: re.compile(p, _FLAGS.get(t, re.IGNORECASE)) for t, p in PATTERNS.items()}


def _parse_date(raw: str) -> str | None:
    text = raw.strip().lower().replace(",", " ").replace(".", " ")
    try:
        if m := re.fullmatch(r"(\d{4})-(\d{1,2})-(\d{1,2})", text):
            y, mo, d = map(int, m.groups())
        elif m := re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", text):
            # US documents: month first.
            mo, d, y = map(int, m.groups())
        elif m := re.fullmatch(r"([a-z]+)\s+(\d{1,2})\s+(\d{4})", text):
            mo, d, y = _MONTHS[m.group(1)], int(m.group(2)), int(m.group(3))
        elif m := re.fullmatch(r"(\d{1,2})\s+([a-z]+)\s+(\d{4})", text):
            d, mo, y = int(m.group(1)), _MONTHS[m.group(2)], int(m.group(3))
        else:
            return None
        return date(y, mo, d).isoformat()
    except (KeyError, ValueError):
        return None


def _parse_money(raw: str) -> str | None:
    cleaned = re.sub(r"(?i)usd|\$|,|\s", "", raw)
    try:
        amount = Decimal(cleaned)
    except InvalidOperation:
        return None
    if amount < 0 or amount.as_tuple().exponent < -2:
        return None
    return str(amount.quantize(Decimal("0.01")))


def collapse(text: str) -> str:
    return " ".join(text.split())


def normalize(value_type: ValueType, raw: str | None) -> str | None:
    """Canonical form of a value, or None when it isn't a valid value of this type."""
    if raw is None:
        return None
    raw = collapse(str(raw))
    if not raw:
        return None
    match value_type:
        case "date":
            return _parse_date(raw)
        case "money":
            return _parse_money(raw)
        case "icd10" | "procedure":
            code = raw.upper()
            return code if compiled(value_type).fullmatch(code) else None
        case "id":
            return raw.upper() if compiled("id").fullmatch(raw) else None
        case "number":
            return str(int(raw)) if re.fullmatch(r"\d{1,6}", raw) else None
        case "text":
            return raw.strip(" .;:,")[:500] or None
    return None


def same(value_type: ValueType, a: str | None, b: str | None) -> bool:
    if a is None or b is None:
        return False
    if value_type == "text":
        x, y = a.casefold(), b.casefold()
        # "Example Family Clinic" vs "Example Family Clinic, Suite 4" is the same provider.
        return x == y or x in y or y in x
    return a == b


def find_all(value_type: ValueType, text: str) -> list[tuple[str, int, int]]:
    """Every valid value of this type in `text`, as (normalized, start, end)."""
    found = []
    for m in compiled(value_type).finditer(text):
        value = normalize(value_type, m.group(0))
        if value is not None:
            found.append((value, m.start(), m.end()))
    return found


def appears_in(value_type: ValueType, value: str, text: str) -> bool:
    """Whether `value` (normalized) is actually written in `text`."""
    if value_type == "text":
        return collapse(value).casefold() in collapse(text).casefold()
    return any(v == value for v, _, _ in find_all(value_type, text))
