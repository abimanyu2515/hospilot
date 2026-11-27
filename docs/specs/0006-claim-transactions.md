# 0006. Claim transactions

**Date**: 2026-11-28
**Status**: Implemented (automated verification complete; browser check pending)

## Summary

ClearClaim needs a transaction ledger for every claim: billed charges, insurer payments, patient responsibility, and adjustments. Each transaction carries a date, type, amount, status, and source or reference. A claim-level summary shows billed, approved, paid, and outstanding amounts, with recorded values visually distinct from estimates. All data is synthetic demo data; no payments are initiated and no real financial accounts are touched.

## Context

A reviewer opening a claim must see how each displayed total relates to the underlying transaction records. Today the claim shows only a single billed amount with no ledger, so a reviewer cannot trace an approved or paid figure to its source records. Missing or pending amounts are hidden rather than identified. The feature must stay read-only for money: viewing transactions is in scope, initiating payments and accessing bank accounts are out of scope.

## Requirements

User stories:
- As a claims reviewer, I want to see billed, approved, paid, and outstanding totals for a claim so I know what is owed and what has been paid.
- As a claims reviewer, I want a transaction history listing date, type, amount, status, and source or reference so I can trace each total to its records.
- As a claims reviewer, I want recorded values visually distinct from estimates so I do not mistake an estimate for a posted amount.
- As a claims reviewer, I want missing or pending amounts identified clearly so nothing is read as zero when it is unknown.
- As a claims reviewer, I want to filter all transactions by type and status so I can find a specific payment or adjustment.

Acceptance criteria:
- **AC-1**: A claim-level summary shows billed, approved, paid, and outstanding amounts, each traceable to underlying transaction records.
- **AC-2**: Each transaction shows date, type, amount, status, and source or reference.
- **AC-3**: Recorded values are visually distinct from estimated values.
- **AC-4**: Missing or pending amounts are identified clearly, never shown as zero.
- **AC-5**: The transactions listing supports filtering by transaction type and by status.
- **AC-6**: All transaction data is synthetic; no real financial accounts and no payment initiation.

## Options considered

### Option 1: Server-side transaction ledger (recommended)

A new `claim_transactions` database table with an Alembic migration, a Clerk-protected API router (`GET /api/v1/transactions`, `GET /api/v1/claims/{cn}/transactions`, `POST /api/v1/transactions`), RLS enabled, and `anon`/`authenticated` revoked. Frontend reads through `api.ts` mirroring `schemas.py` and a `use-claim-transactions` hook, rendered in a Transactions section on the claim detail view.

**Pros**: consistent with the existing documents and coverage-checks pattern; transactions are attributable, reviewable, and survive across sessions; every `/api/v1` route is Clerk-protected per project rule.

**Cons**: adds a database dependency and a new migration; more surface to test than a frontend-only store.

### Option 2: Frontend-only demo data

Transactions live in frontend demo records only, with no backend table or API, consistent with how reviewer decisions were stored before Feature 05.

**Pros**: no database or migration; fastest to build.

**Cons**: transactions are not attributable to a reviewer, not reviewable across sessions, and break the pattern that every `/api/v1` route is Clerk-protected; the `/api/v1/transactions` listing the user asked for cannot exist.

## Decision

Chosen option: Option 1, server-side transaction ledger with a `/api/v1/transactions` listing route plus per-claim endpoint, and a Transactions section on the claim detail view.

**Implementation skills**: none

## Rationale

The codebase already stores documents, extraction, and coverage-check reviews in database tables with Clerk-protected APIs and RLS, so a server-side ledger keeps one consistent pattern instead of introducing a second, frontend-only store. A fixed transaction-type enum keeps the ledger simple and filterable. Computing totals at read time from the transaction rows avoids stale derived fields, matching the existing guidance against storing computed values. All amounts stay synthetic and read-only, honoring the out-of-scope boundary on payments and bank access.

## Feature design

Data model sketch:
- `claim_transactions` table:
  - `id` uuid PK
  - `claim_number` string(32), indexed, validated against known demo claims (no FK since demo claims are served from memory)
  - `transaction_type` string(32): billed, insurer_payment, patient_responsibility, adjustment
  - `amount` numeric(12, 2), nonnegative
  - `currency` string(3), uppercase and matching the claim currency
  - `status` string(16): recorded, estimated, pending
  - `reference` string(255), required and nonblank: source or reference, e.g. EOB number, payment reference, adjustment code
  - `occurred_at` datetime
  - `created_at` datetime server default now()
  - Check constraints: transaction_type in the four values; status in recorded/estimated/pending; amount >= 0

State transitions:
- Transaction rows are append-only; no edits or deletes in this feature. To reflect a confirmed source, add a new recorded row with its source reference; the prior estimate remains in history. Pending means the amount is expected but not yet posted.

API surface:
| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| /api/v1/transactions | GET | type?, status?, claim_number?, from_date?, to_date?, limit, offset | transaction list, total | bearer | 401, 422 |
| /api/v1/claims/{cn}/transactions | GET | type?, status?, limit, offset | filtered transaction page, total, status-aware claim summary | bearer | 401, 404, 422 |
| /api/v1/transactions | POST | claim_number, transaction_type, amount, currency, status, reference, occurred_at | created transaction | bearer | 401, 404, 422 |

Value sourcing:
| Action | Value produced / displayed | Source |
|---|---|---|
| Claim-level summary | billed, approved, paid, outstanding totals | summed from `claim_transactions` rows by type and status; missing values remain unavailable |
| Transaction history row | date, type, amount, status, reference | `occurred_at`, `transaction_type`, `amount`, `status`, `reference` columns |
| Recorded vs estimated label | Status badge and separate summary amount | `status` column: recorded vs estimated |
| Pending amount flag | "pending" label on the summary | rows with status pending |

Key invariants:
- Amounts are nonnegative; currency is ISO 4217 three-letter code.
- A transaction's currency must match the claim's currency; the demo claims currently use USD.
- Recorded totals include only recorded transactions; estimates and pending amounts are displayed separately.
- Approved is derived from billed charges plus adjustments; outstanding is approved less recorded insurer payments.
- Patient responsibility is an amount owed, not a payment, and is not subtracted from paid or outstanding.
- Outstanding is shown only when recorded approved and insurer-payment amounts are both available.
- Transaction rows are append-only; no update or delete in this feature.
- `claim_number` must be a known demo claim.
- All data is synthetic; no real financial accounts.

Security model:
- Every `/api/v1` route requires a signed-in Clerk session token; `/health` stays public.
- `claim_transactions` enables RLS and revokes `anon` and `authenticated`, matching migrations 0001-0006.
- Transactions are view-only; POST creates records but initiates no payment and touches no bank account.

Configuration required:
- None. No new environment variables or credentials beyond the existing Clerk token and `NEXT_PUBLIC_API_BASE_URL`.

Critical test scenarios:
- Happy path: open a claim detail view and confirm the summary totals equal the sum of its transaction rows and the history lists each transaction with date, type, amount, status, reference, verifies AC-1, AC-2.
- Failure case: an unknown claim_number on POST returns 404 with a readable detail, verifies AC-6 boundary.
- Auth/permission: an unsigned-in request to `/api/v1/transactions` returns 401, verifies the Clerk-protection boundary.

## Build plan

Ordered tasks (Tracer Bullet: thin end-to-end slice through DB, API, and UI first):

1. Create migration 0006 for the `claim_transactions` table plus the ORM model, satisfies AC-1, AC-2, AC-4.
2. Add `TransactionIn`/`TransactionOut` schemas to `backend/app/schemas.py`, satisfies AC-2.
3. Add transaction routers with filtered, paginated global and claim-specific reads plus create; wire into `main.py`, satisfies AC-1, AC-2, AC-5.
4. Add backend tests for transaction routes (list, per-claim, create, 401, 404, 422), satisfies AC-1 through AC-5.
5. Add `api.ts` client types and functions mirroring `schemas.py`, plus `use-claim-transactions` hook, satisfies AC-1, AC-2, AC-5.
6. Add Transactions section on the claim detail view: summary card (billed/approved/paid/outstanding), explicit unavailable/estimated/pending amounts, add-entry form, and history filters, satisfies AC-1 through AC-5.
7. Frontend lint, typecheck, and production build, satisfies AC-1 through AC-6.

## Consequences

Positive:
- Reviewers can trace every displayed total to its underlying transaction records, with recorded vs estimated visually distinct.
- A global `/api/v1/transactions` listing with filters lets reviewers find a specific payment or adjustment across claims.

Negative / tradeoffs:
- Adds a database dependency, a new migration, and a new router to test; more surface than a frontend-only store.
- Transactions are append-only in this feature; correcting a wrongly posted amount requires a new offsetting transaction rather than an edit.

Neutral:
- No new environment variables; no Plaid or payment-provider integration; no real financial accounts.

## Follow-up

- [ ] Decide whether a dedicated `/transactions` frontend page is wanted in addition to the claim-detail section.
- [ ] Browser check for the Transactions section in the F11 quality pass.

## References

Project sources:
- `AGENTS.md` (root): review decision rules, KindLabel distinctions, synthetic-data-only rule, Clerk-protected `/api/v1`, Alembic-only schema changes, RLS on new public tables.
- `backend/app/models.py`: existing ORM table pattern (claims, claim_documents, coverage_check_reviews).
- `backend/app/routers/coverage.py`: router pattern with Clerk auth, session, readable `detail` errors.
- `backend/app/schemas.py`: schemas the new transaction schemas must mirror.
- `frontend/src/lib/api.ts`: client the new transaction client must mirror.
- `frontend/src/components/claim/claim-detail-view.tsx`: where the Transactions section mounts.
- `frontend/src/components/ui/kind-label.tsx`: KindLabel for recorded vs estimated visual distinction.
- `design.md`: writing rules (plain verbs, sentence case), status colors.

Practices & standards:
- Pagination is not optional on list endpoints.
- Computing derived values at read time rather than storing them.
- Automated findings never presented as coverage decisions; evidence, automated findings, and reviewer decisions visually distinct.
- Synthetic demo data only; no real patient, member, provider, or financial data.
