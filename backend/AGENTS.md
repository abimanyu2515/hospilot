# Backend (ClearClaim API)

## Overview

FastAPI service that serves synthetic demo claims, verifies Clerk sign in, and stores uploaded claim documents (metadata in Postgres, files in a private Supabase Storage bucket). It starts and runs with nothing configured; each missing piece only disables the routes that need it.

## Key files

| File | Owns |
|---|---|
| `app/main.py` | App factory, CORS, the authed `/api/v1` router, the "database not configured" 503 handler |
| `app/config.py` | `Settings` and `LLMSettings`, read from env / `.env` only |
| `app/auth.py` | `require_user`: Clerk JWT verified locally against Clerk's JWKS (no secret key) |
| `app/db.py` | Lazy engine, `get_session`, readiness probe |
| `app/storage.py` | `DocumentStorage` protocol and the Supabase Storage REST client |
| `app/documents.py` | Upload validation: extension, magic bytes, 20 MB cap, filename cleaning |
| `app/routers/` | `health`, `claims` (in memory `DEMO_CLAIMS`), `documents` |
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
- Nothing calls an LLM yet. Future AI code reads `LLMSettings` only (provider `none` by default), never provider specific env vars.
- `ruff check` and `ruff format` are enforced (line length 100).

## Gotchas

- Tests need no database, Clerk, or Supabase: `conftest.py` forces `ENVIRONMENT=test` and `LLM_PROVIDER=none`, `authed_client` overrides `require_user`, and `test_documents.py` uses in memory SQLite plus a fake storage.
- `DATABASE_URL` is rewritten to the `postgresql+psycopg://` driver; prepared statements are disabled so the Supabase transaction pooler also works.
- The service role key bypasses RLS: backend only, never logged, never returned.

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
