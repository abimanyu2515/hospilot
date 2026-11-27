from datetime import UTC, datetime
from decimal import Decimal

import pytest

from app.models import ClaimTransaction

CLAIM = "DEMO-0001"
OCCURRED_AT = "2026-11-20T12:00:00Z"


def _insert_transaction(
    factory,
    *,
    transaction_type="billed",
    amount="145.00",
    status="recorded",
    claim_number=CLAIM,
):
    with factory() as session:
        transaction = ClaimTransaction(
            claim_number=claim_number,
            transaction_type=transaction_type,
            amount=Decimal(amount),
            currency="USD",
            status=status,
            reference=f"REF-{transaction_type}-{status}",
            occurred_at=datetime(2026, 11, 20, 12, 0, tzinfo=UTC),
        )
        session.add(transaction)
        session.commit()
        return transaction.id


def test_transaction_routes_require_authentication(client):
    response = client.get("/api/v1/transactions")

    assert response.status_code == 401


def test_transaction_routes_are_documented(client):
    paths = client.get("/openapi.json").json()["paths"]

    assert {
        "/api/v1/transactions",
        "/api/v1/claims/{claim_number}/transactions",
    } <= paths.keys()


def test_list_transactions_filters_and_paginates(authed_client, db):
    _insert_transaction(db, transaction_type="billed", amount="145.00")
    _insert_transaction(db, transaction_type="insurer_payment", amount="100.00")
    _insert_transaction(
        db, transaction_type="insurer_payment", amount="25.00", claim_number="DEMO-0002"
    )

    response = authed_client.get(
        "/api/v1/transactions?type=insurer_payment&status=recorded&limit=1"
    )

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 2
    assert len(body["transactions"]) == 1
    assert body["transactions"][0]["transaction_type"] == "insurer_payment"


def test_list_transactions_rejects_unknown_status(authed_client, db):
    response = authed_client.get("/api/v1/transactions?status=unknown")

    assert response.status_code == 422


def test_list_transactions_rejects_reversed_date_range(authed_client, db):
    response = authed_client.get(
        "/api/v1/transactions?from_date=2026-11-21T00:00:00Z&to_date=2026-11-20T00:00:00Z"
    )

    assert response.status_code == 422
    assert response.json()["detail"] == "The start date must be on or before the end date."


def test_list_claim_transactions_checks_claim_number(authed_client, db):
    _insert_transaction(db)
    _insert_transaction(db, transaction_type="billed", amount="200.00", status="estimated")
    _insert_transaction(db, transaction_type="insurer_payment", amount="50.00")

    response = authed_client.get(
        f"/api/v1/claims/{CLAIM}/transactions?type=billed&status=recorded&limit=1"
    )
    unknown = authed_client.get("/api/v1/claims/DEMO-9999/transactions")

    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 1
    assert len(body["transactions"]) == 1
    assert body["summary"]["billed"] == {
        "recorded": "145.00",
        "estimated": "200.00",
        "pending": None,
    }
    assert body["summary"]["paid"]["recorded"] == "50.00"
    assert body["summary"]["outstanding"]["recorded"] == "95.00"
    assert unknown.status_code == 404


def test_create_transaction_records_signed_in_reviewer(authed_client, db):
    response = authed_client.post(
        "/api/v1/transactions",
        json={
            "claim_number": CLAIM,
            "transaction_type": "billed",
            "amount": "145.00",
            "currency": "USD",
            "status": "recorded",
            "reference": "SYNTHETIC-EOB-1",
            "occurred_at": OCCURRED_AT,
        },
    )

    assert response.status_code == 201
    body = response.json()
    assert body["claim_number"] == CLAIM
    assert body["amount"] == "145.00"
    assert body["posted_by"] == "user_test"


def test_create_transaction_rejects_unknown_claim(authed_client, db):
    response = authed_client.post(
        "/api/v1/transactions",
        json={
            "claim_number": "DEMO-9999",
            "transaction_type": "billed",
            "amount": "10.00",
            "currency": "USD",
            "reference": "SYNTHETIC-EOB-UNKNOWN",
            "occurred_at": OCCURRED_AT,
        },
    )

    assert response.status_code == 404
    assert response.json()["detail"] == "There's no claim DEMO-9999. Choose another claim."


@pytest.mark.parametrize(
    ("amount", "currency"),
    [("-0.01", "USD"), ("10.00", "usd"), ("10.00", "US1")],
)
def test_create_transaction_rejects_invalid_amount_or_currency(authed_client, db, amount, currency):
    response = authed_client.post(
        "/api/v1/transactions",
        json={
            "claim_number": CLAIM,
            "transaction_type": "billed",
            "amount": amount,
            "currency": currency,
            "reference": "SYNTHETIC-REF",
            "occurred_at": OCCURRED_AT,
        },
    )

    assert response.status_code == 422


def test_create_transaction_requires_claim_currency(authed_client, db):
    response = authed_client.post(
        "/api/v1/transactions",
        json={
            "claim_number": CLAIM,
            "transaction_type": "billed",
            "amount": "10.00",
            "currency": "CAD",
            "reference": "SYNTHETIC-REF",
            "occurred_at": OCCURRED_AT,
        },
    )

    assert response.status_code == 422
    assert response.json()["detail"] == "Use USD for claim DEMO-0001."


def test_create_transaction_rejects_blank_reference(authed_client, db):
    response = authed_client.post(
        "/api/v1/transactions",
        json={
            "claim_number": CLAIM,
            "transaction_type": "billed",
            "amount": "10.00",
            "currency": "USD",
            "reference": "   ",
            "occurred_at": OCCURRED_AT,
        },
    )

    assert response.status_code == 422
