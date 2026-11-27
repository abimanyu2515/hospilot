# Backend (ClearClaim API)

## Overview

FastAPI service that serves synthetic demo claims, verifies Clerk sign in, stores uploaded claim documents (metadata in Postgres, files in a private Supabase Storage bucket), reads them automatically, and supports claim chat grounded in evidence. It starts and runs with nothing configured; each missing piece only disables the routes that need it.

## Key files

| File | Owns |
|---|---|
| `app/main.py` | App factory, CORS, the authed `/api/v1` router, the "database not configured" 503 handler |
| `app/config.py` | `Settings` and `LLMSettings`, read from env / `.env` only |
| `app/auth.py` | `require_user`: Clerk JWT verified locally against Clerk's JWKS (no secret key) |
| `app/db.py` | Lazy engine, `get_session`, readiness probe |
| `app/storage.py` | `DocumentStorage` protocol and the Supabase Storage REST client |
| `app/documents.py` | Upload validation: extension, magic bytes, 20 MB cap, filename cleaning |
| `app/routers/` | `health`, `claims` (in memory `DEMO_CLAIMS`), `documents`, `extraction`, `coverage`, `decisions`, `transactions`, `chat` |
| `app/extraction/` | Document reading: `text` (pypdf), `rules`, `llm` (OpenAI-compatible adapter), `reconcile` (confidence), `service` (background task) |
| `app/coverage/` | Policy coverage checks: `policy` (loads `policies/cc-demo-2026.json`), `evidence` (facts from extracted fields, the claim form, and plan records), `rules` (one evaluator per rule type) |
| `app/chat/` | Backend claim evidence context, prompt rules, citation validation, and chat answers |
| `scripts/make_demo_documents.py` | Writes the synthetic PDFs in `demo-documents/` |
| `app/models.py`, `alembic/versions/` | ORM models and the migrations that must match them |

## Commands

Use the venv interpreter (`.venv\Scripts\python.exe` on Windows, `.venv/bin/python` elsewhere), for example `.venv\Scripts\python.exe -m pytest`.

```bash
alembic upgrade head          # apply migrations (reads DATABASE_URL, never alembic.ini)
alembic upgrade head --sql    # render SQL offline, touches nothing
alembic check                 # models vs migrations drift
```

## Conventions

- Config comes only from env through `get_settings()` (cached). Blank strings become `None`.
- Missing config answers 503 with a message naming the variable to set (Clerk, `DATABASE_URL`, `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`), never a crash at startup.
- Dependencies are FastAPI `Depends` functions (`require_user`, `get_session`, `get_storage`), so tests swap them with `app.dependency_overrides`.
- Demo claims live in memory (`routers/claims.py`), not in the `claims` table. `claim_documents` has no foreign key and validates claim numbers against `DEMO_CLAIMS`.
- Store content types sniffed from the bytes, never the client's claim; never use a user's filename in a storage path.
- Document extraction and claim chat use `LLMSettings` through `get_llm` (provider `none` by default, which means AI features are not configured), never provider-specific env vars. Extraction values carry verbatim quotes that `reconcile` checks against document text. Chat uses bounded evidence and validates source IDs before returning answers.
- Extraction runs as a `BackgroundTasks` job with its own session from `get_session_factory`, and never raises. Failures end as a `failed` row with a readable `detail`.
- Coverage checks are deterministic (no LLM), read rules and clause wording only from the policy config, and never output a decision. A missing or conflicting fact must yield `needs_information` or `conflict`, never a default. Reviews (`coverage_check_reviews`) store the check's evidence fingerprint and never change an outcome.
- `ruff check` and `ruff format` are enforced (line length 100).

## Gotchas

- Tests need no database, Clerk, or Supabase: `conftest.py` forces `ENVIRONMENT=test` and `LLM_PROVIDER=none`, `authed_client` overrides `require_user`, and the `db` and `storage` fixtures in `conftest.py` give in-memory SQLite (also overriding `get_session_factory`) and a fake storage. Extraction tests override `get_llm` with a fake LLM.
- `DATABASE_URL` is rewritten to the `postgresql+psycopg://` driver; prepared statements are disabled so the Supabase transaction pooler also works.
- The service role key bypasses RLS: backend only, never logged, never returned.

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
