# ClearClaim

AI assisted health insurance claims review (demo). Two apps: `frontend/` (reviewer workspace) and `backend/` (API).

## Stack

- **Frontend**: TypeScript, Next.js 16.4 (App Router, cache components), React 19.3, Tailwind CSS v4, Clerk (`@clerk/nextjs`); npm
- **Backend**: Python 3.12+, FastAPI, SQLAlchemy 2, Alembic, psycopg 3, PyJWT, httpx; pip in `backend/.venv`
- **Data**: Supabase Postgres (pgvector) and Supabase Storage (private `claim-documents` bucket)

## Build approach

<TBD, set by /scope>

## Commands

```bash
# Install
cd backend && python -m venv .venv && pip install -e ".[dev]"   # then: alembic upgrade head
cd frontend && npm install

# Dev server (two terminals)
cd backend && uvicorn app.main:app --reload    # http://localhost:8000, docs at /docs
cd frontend && npm run dev                     # http://localhost:3000

# Build
cd frontend && npm run build

# Test and checks
cd backend && pytest && ruff check . && ruff format --check .
cd frontend && npm run lint && npm run typecheck
```

## Specs

Stored in `docs/specs/`. Format: `docs/specs/NNNN-title.md`.

## Rules

- Synthetic demo data only. Never real patient, member, or provider data, in code, seeds, or uploads.
- Automated findings are never presented as coverage decisions. Evidence, automated checks, and reviewer decisions stay visually distinct (`KindLabel`).
- Every `/api/v1` route requires a Clerk session token; only `/health` routes are public.
- Secrets stay in `backend/.env`. The browser talks only to the API, never to the database or Storage; nothing secret gets a `NEXT_PUBLIC_` prefix.
- `frontend/src/lib/api.ts` mirrors `backend/app/schemas.py`; change both together.
- API errors carry a human readable `detail` string that the UI shows as is. Wording follows `design.md` "Writing": plain verbs, sentence case, say what happened and what to do.
- Schema changes go only through Alembic. Every new `public` table enables RLS and revokes `anon` and `authenticated`.
- After a feature ships, record it in `progress-tracker.md` and keep the README API and env tables current.

## Agent skills

MCP servers: supabase (configured in `.mcp.json`, needs authorizing via `/mcp`)

## Context files

- [backend/app/chat/AGENTS.md](backend/app/chat/AGENTS.md): Claim evidence context, validated citations, and private reviewer chat
- [frontend/AGENTS.md](frontend/AGENTS.md): Next.js reviewer workspace, data flow, design tokens, UI conventions
- [backend/AGENTS.md](backend/AGENTS.md): FastAPI service, auth, config, storage, migrations, test setup
- [design.md](design.md): the visual system (colors, type, layout, writing, quality floor)
- [progress-tracker.md](progress-tracker.md): feature by feature build log

_Drafted by /audit from the repo, worth a quick human pass. Edit freely: once a line stops matching this draft, later runs treat it as curated and will flag rather than overwrite it._
