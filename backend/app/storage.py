"""Object storage for uploaded claim documents (Supabase Storage).

The backend writes to a private bucket with the service-role key, so the
browser never talks to Storage directly and never sees the key.
"""

import logging
from typing import Annotated, Protocol
from urllib.parse import quote

import httpx
from fastapi import Depends, HTTPException, status

from app.config import Settings, get_settings

logger = logging.getLogger(__name__)


class StorageError(RuntimeError):
    """Storage rejected the request or couldn't be reached."""


class DocumentStorage(Protocol):
    def put(self, path: str, data: bytes, content_type: str) -> None: ...

    def get(self, path: str) -> bytes: ...

    def delete(self, path: str) -> None: ...


class SupabaseStorage:
    """Minimal client for the Supabase Storage REST API."""

    def __init__(self, url: str, service_role_key: str, bucket: str, timeout: float = 30.0):
        self._base = f"{url.rstrip('/')}/storage/v1/object"
        self._bucket = bucket
        self._headers = {
            "Authorization": f"Bearer {service_role_key}",
            "apikey": service_role_key,
        }
        self._timeout = timeout

    def _object_url(self, path: str) -> str:
        return f"{self._base}/{quote(self._bucket)}/{quote(path)}"

    def put(self, path: str, data: bytes, content_type: str) -> None:
        try:
            response = httpx.post(
                self._object_url(path),
                content=data,
                headers={**self._headers, "Content-Type": content_type, "x-upsert": "false"},
                timeout=self._timeout,
            )
        except httpx.HTTPError as exc:
            raise StorageError(f"Storage unreachable: {type(exc).__name__}") from exc
        if response.status_code >= 400:
            # Body may describe the bucket config; log it server-side only.
            logger.warning("Storage upload failed (%s): %s", response.status_code, response.text)
            raise StorageError(f"Storage rejected the upload ({response.status_code})")

    def get(self, path: str) -> bytes:
        try:
            response = httpx.get(
                self._object_url(path), headers=self._headers, timeout=self._timeout
            )
        except httpx.HTTPError as exc:
            raise StorageError(f"Storage unreachable: {type(exc).__name__}") from exc
        if response.status_code >= 400:
            logger.warning("Storage download failed (%s): %s", response.status_code, response.text)
            raise StorageError(f"Storage rejected the download ({response.status_code})")
        return response.content

    def delete(self, path: str) -> None:
        try:
            response = httpx.delete(
                self._object_url(path), headers=self._headers, timeout=self._timeout
            )
        except httpx.HTTPError as exc:
            raise StorageError(f"Storage unreachable: {type(exc).__name__}") from exc
        # 404: already gone, which is the outcome we wanted.
        if response.status_code >= 400 and response.status_code != 404:
            logger.warning("Storage delete failed (%s): %s", response.status_code, response.text)
            raise StorageError(f"Storage rejected the delete ({response.status_code})")


def get_storage(settings: Annotated[Settings, Depends(get_settings)]) -> DocumentStorage:
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "Document storage isn't configured on the API. Set SUPABASE_URL and "
            "SUPABASE_SERVICE_ROLE_KEY in backend/.env and restart the backend.",
        )
    return SupabaseStorage(
        settings.supabase_url,
        settings.supabase_service_role_key.get_secret_value(),
        settings.storage_bucket,
    )
