"""Read the text layer of an uploaded document, page by page.

Only PDFs with selectable text can be read. Images and scans are reported as
unreadable with a reason the reviewer can act on: there is no OCR, so nothing is
ever guessed from pixels.
"""

import io
import logging
from dataclasses import dataclass

from pypdf import PdfReader
from pypdf.errors import PdfReadError

logger = logging.getLogger(__name__)

# Below this many letters or digits per page on average, a PDF is treated as a scan.
_MIN_CHARS_PER_PAGE = 20

IMAGE_REASON = (
    "This is an image, so there's no text to read. "
    "Upload the document as a PDF with selectable text."
)
SCAN_REASON = (
    "This PDF has no selectable text, so it's probably a scan. Upload a PDF with selectable text."
)
ENCRYPTED_REASON = "This PDF is password-protected. Remove the password, then upload it again."
DAMAGED_REASON = (
    "This PDF couldn't be opened. It may be damaged. Save or export it again, "
    "then upload the new file."
)


@dataclass(frozen=True)
class PageText:
    pages: list[str]


@dataclass(frozen=True)
class Unreadable:
    reason: str
    page_count: int | None = None


def read_text(data: bytes, content_type: str) -> PageText | Unreadable:
    if content_type != "application/pdf":
        return Unreadable(IMAGE_REASON)

    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            return Unreadable(ENCRYPTED_REASON)
        pages = [page.extract_text() or "" for page in reader.pages]
    except (PdfReadError, ValueError, KeyError, TypeError, OSError) as exc:
        logger.info("PDF could not be read: %s", type(exc).__name__)
        return Unreadable(DAMAGED_REASON)
    except Exception as exc:  # pypdf raises a wide range of errors on malformed input
        logger.info("PDF could not be read: %s", type(exc).__name__, exc_info=exc)
        return Unreadable(DAMAGED_REASON)

    if not pages:
        return Unreadable(DAMAGED_REASON, page_count=0)
    meaningful = sum(ch.isalnum() for text in pages for ch in text)
    if meaningful < _MIN_CHARS_PER_PAGE * len(pages):
        return Unreadable(SCAN_REASON, page_count=len(pages))
    return PageText(pages=pages)
