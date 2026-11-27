"""Claim document upload API, against in-memory SQLite and a fake object store."""

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import Settings, get_settings
from app.db import Base, get_session
from app.documents import MAX_BYTES, clean_filename
from app.main import app
from app.models import ClaimDocument
from app.storage import StorageError, get_storage

PDF = b"%PDF-1.7\n" + b"0" * 64
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64
URL = "/api/v1/claims/DEMO-0003/documents"


class FakeStorage:
    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, str]] = {}
        self.fail_put = False
        self.fail_delete = False

    def put(self, path: str, data: bytes, content_type: str) -> None:
        if self.fail_put:
            raise StorageError("boom")
        assert path not in self.objects  # x-upsert: false semantics
        self.objects[path] = (data, content_type)

    def delete(self, path: str) -> None:
        if self.fail_delete:
            raise StorageError("boom")
        self.objects.pop(path, None)


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, expire_on_commit=False)

    def _session():
        with factory() as session:
            yield session

    app.dependency_overrides[get_session] = _session
    yield factory
    engine.dispose()


@pytest.fixture
def storage():
    fake = FakeStorage()
    app.dependency_overrides[get_storage] = lambda: fake
    return fake


@pytest.fixture
def api(authed_client, db, storage):
    return authed_client


def upload(client, name="bill.pdf", data=PDF, kind="bill", content_type="application/pdf"):
    return client.post(URL, files={"file": (name, data, content_type)}, data={"kind": kind})


def test_upload_stores_file_and_row(api, db, storage):
    response = upload(api)

    assert response.status_code == 201
    body = response.json()
    assert body["claim_number"] == "DEMO-0003"
    assert body["kind"] == "bill"
    assert body["original_filename"] == "bill.pdf"
    assert body["content_type"] == "application/pdf"
    assert body["size_bytes"] == len(PDF)
    assert body["uploaded_by"] == "user_test"
    assert body["created_at"]

    [(path, (data, content_type))] = storage.objects.items()
    assert path == f"DEMO-0003/{body['id']}.pdf"
    assert data == PDF and content_type == "application/pdf"
    with db() as session:
        assert session.scalars(select(ClaimDocument)).one().storage_path == path


def test_list_returns_only_this_claims_documents(api):
    upload(api, "a.pdf")
    upload(api, "b.png", PNG, kind="prescription", content_type="image/png")
    api.post(
        "/api/v1/claims/DEMO-0001/documents",
        files={"file": ("other.pdf", PDF, "application/pdf")},
        data={"kind": "policy"},
    )

    body = api.get(URL).json()

    assert body["total"] == 2
    assert {d["original_filename"] for d in body["documents"]} == {"a.pdf", "b.png"}


def test_delete_removes_row_and_object(api, storage):
    doc = upload(api).json()

    assert api.delete(f"{URL}/{doc['id']}").status_code == 204
    assert storage.objects == {}
    assert api.get(URL).json()["total"] == 0


def test_delete_keeps_row_when_storage_fails(api, storage):
    doc = upload(api).json()
    storage.fail_delete = True

    assert api.delete(f"{URL}/{doc['id']}").status_code == 502
    assert api.get(URL).json()["total"] == 1


def test_delete_rejects_document_from_another_claim(api):
    doc = upload(api).json()

    response = api.delete(f"/api/v1/claims/DEMO-0001/documents/{doc['id']}")

    assert response.status_code == 404


@pytest.mark.parametrize(
    ("name", "data", "expected"),
    [
        ("notes.docx", b"PK\x03\x04", 415),
        ("no-extension", PDF, 415),
        ("renamed.pdf", PNG, 415),  # contents don't match the extension
        ("empty.pdf", b"", 422),
    ],
)
def test_rejects_invalid_files(api, storage, name, data, expected):
    response = upload(api, name, data)

    assert response.status_code == expected
    assert isinstance(response.json()["detail"], str)
    assert storage.objects == {}


def test_rejects_files_over_20_mb(api, storage):
    response = upload(api, "big.pdf", PDF + b"0" * (MAX_BYTES - len(PDF) + 1))

    assert response.status_code == 413
    assert "20 MB" in response.json()["detail"]
    assert storage.objects == {}


def test_accepts_file_of_exactly_20_mb(api):
    assert upload(api, "max.pdf", PDF + b"0" * (MAX_BYTES - len(PDF))).status_code == 201


@pytest.mark.parametrize(
    ("name", "data"),
    [
        ("scan.jpeg", b"\xff\xd8\xff\xe0" + b"0" * 16),
        ("scan.TIF", b"II*\x00" + b"0" * 16),
        ("scan.tiff", b"MM\x00*" + b"0" * 16),
    ],
)
def test_accepts_image_formats(api, name, data):
    assert upload(api, name, data, content_type="application/octet-stream").status_code == 201


def test_rejects_unknown_kind(api):
    response = upload(api, kind="clinical_note")

    assert response.status_code == 422
    assert "document type" in response.json()["detail"]


def test_unknown_claim_is_404(api):
    response = api.post(
        "/api/v1/claims/DEMO-9999/documents",
        files={"file": ("bill.pdf", PDF, "application/pdf")},
        data={"kind": "bill"},
    )

    assert response.status_code == 404


def test_storage_failure_is_502_and_saves_nothing(api, db, storage):
    storage.fail_put = True

    assert upload(api).status_code == 502
    with db() as session:
        assert session.scalars(select(ClaimDocument)).all() == []


def test_database_failure_cleans_up_stored_object(api, storage, monkeypatch):
    def broken_commit(self):
        raise OperationalError("COMMIT", {}, Exception("db down"))

    monkeypatch.setattr(Session, "commit", broken_commit)

    assert upload(api).status_code == 503
    assert storage.objects == {}


def test_storage_not_configured_is_503(authed_client, db):
    app.dependency_overrides[get_settings] = lambda: Settings(
        supabase_url=None, supabase_service_role_key=None
    )

    response = upload(authed_client)

    assert response.status_code == 503
    assert "SUPABASE_URL" in response.json()["detail"]


def test_requires_sign_in(client):
    assert client.get(URL).status_code in (401, 503)
    assert upload(client).status_code in (401, 503)


def test_clean_filename_strips_paths_and_control_characters():
    assert clean_filename("C:\\Users\\x\\bill.pdf") == "bill.pdf"
    assert clean_filename("../../etc/pa\x00ss.pdf") == "pass.pdf"
    assert clean_filename("") == "document"
    long = clean_filename("a" * 300 + ".pdf")
    assert len(long) == 255 and long.endswith(".pdf")
