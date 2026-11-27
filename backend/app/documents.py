"""Validation rules for uploaded claim documents.

The frontend runs the same checks first (upload-form.tsx) so people get
instant feedback, but these are the ones that count.
"""

import re
import unicodedata
from dataclasses import dataclass
from typing import BinaryIO

from fastapi import HTTPException, status

MAX_BYTES = 20 * 1024 * 1024
MAX_FILENAME_LENGTH = 255

# Extension -> canonical MIME type. The stored content type is derived from the
# file's actual bytes, never from what the client claims.
EXTENSION_TYPES: dict[str, str] = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".tif": "image/tiff",
    ".tiff": "image/tiff",
}

_SIGNATURES: tuple[tuple[bytes, str], ...] = (
    (b"%PDF-", "application/pdf"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"II*\x00", "image/tiff"),
    (b"MM\x00*", "image/tiff"),
)

_UNSUPPORTED = "Use a PDF, JPG, PNG, or TIFF file."


@dataclass(frozen=True)
class ValidatedFile:
    data: bytes
    extension: str
    content_type: str
    filename: str


def _sniff(data: bytes) -> str | None:
    for signature, content_type in _SIGNATURES:
        if data.startswith(signature):
            return content_type
    return None


def clean_filename(raw: str | None) -> str:
    """Display-only name: last path segment, no control characters, bounded length."""
    name = re.split(r"[\\/]", raw or "")[-1]
    name = "".join(ch for ch in name if unicodedata.category(ch)[0] != "C").strip()
    if not name:
        return "document"
    if len(name) > MAX_FILENAME_LENGTH:
        stem, dot, ext = name.rpartition(".")
        keep = MAX_FILENAME_LENGTH - len(dot + ext)
        name = (stem[:keep] + dot + ext) if dot and keep > 0 else name[:MAX_FILENAME_LENGTH]
    return name


def validate_upload(raw_filename: str | None, stream: BinaryIO) -> ValidatedFile:
    filename = clean_filename(raw_filename)
    dot = filename.rfind(".")
    extension = filename[dot:].lower() if dot > 0 else ""
    expected = EXTENSION_TYPES.get(extension)
    if expected is None:
        raise HTTPException(status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, _UNSUPPORTED)

    # Read one byte past the limit so "exactly 20 MB" passes and anything larger fails.
    data = stream.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE,
            "Files must be 20 MB or smaller. Split or compress the file and try again.",
        )
    if not data:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "This file is empty. Check that it saved correctly, then choose it again.",
        )

    actual = _sniff(data)
    if actual != expected:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            f"This file's contents don't match its {extension} extension. {_UNSUPPORTED}",
        )
    return ValidatedFile(data=data, extension=extension, content_type=actual, filename=filename)
