# ClearClaim

AI-assisted health-insurance claims review — **demo**. This repository contains the
reviewer workspace, a typed API, document uploads, and automated reading of uploaded
documents for **synthetic** demo claims. It contains no real patient information. The
LLM is used for document extraction and claim chat, only when a provider is configured.

```
frontend/         Next.js 16 (App Router) + TypeScript + Tailwind CSS v4
backend/          FastAPI + SQLAlchemy 2 + Alembic (Python 3.12+)
  app/            config, db, models, schemas, routers
  app/extraction/ document reading: PDF text, rule-based reader, LLM reader, cross-check
  alembic/        migrations (0001: pgvector + claims + RLS; 0002: claim_documents + storage bucket;
                  0003: document_extractions + extracted_fields; 0004: coverage reviews;
                  0005: reviewer decisions; 0006: claim transactions;
                  0007: private AI chat history)
  demo-documents/ synthetic PDFs to upload (regenerate: python scripts/make_demo_documents.py)
  tests/          pytest suite
```

## Architecture

```mermaid
flowchart LR
  reviewer([Reviewer]) --> web[Next.js reviewer workspace]
  web <-->|Sign in and session| clerk[Clerk]
  web -->|Bearer session token| api[FastAPI API]
  api -->|Verifies token with Clerk JWKS| clerk
  catalog[In-memory synthetic claim summaries] --> api
  api -->|Claims and saved review data| web
  fixtures[Bundled synthetic claim details] -->|Joined in the browser| web
  api -->|Metadata, extractions, reviews, decisions, transactions, chat history| db[(Supabase Postgres)]
  api -->|Private document files| storage[(Supabase Storage)]
  api -->|Document text for extraction, bounded evidence for chat| llm[Configured OpenAI-compatible LLM]
```

Only the API connects to Postgres and Storage. The workspace joins API claim summaries
with bundled synthetic claim details. Policy checks are deterministic; extraction and
chat use the configured LLM when it is available.

## Application workflow

```mermaid
flowchart TD
  signin[Reviewer signs in with Clerk] --> load[Load synthetic claims and saved decisions]
  load --> combine[Join API claims with synthetic claim details]
  combine --> select[Select a claim]
  select --> review[Review status, documents, policy checks, flags and timeline]
  review --> moreEvidence{Need more evidence?}
  moreEvidence -->|Yes| upload[Upload a synthetic document]
  upload --> store[API validates file, stores it privately and records metadata]
  store --> extract[Read PDF text and extract fields in background, using the LLM when configured]
  extract --> checks[Recalculate deterministic policy checks]
  checks --> review
  moreEvidence -->|No| copilot{Need a cited explanation?}
  copilot -->|Yes| question[Ask about the claim in AI copilot]
  question --> context[Backend builds trusted claim evidence]
  context --> answer[Configured LLM drafts an answer with source IDs]
  answer --> validate[API validates citations and saves chat history]
  validate --> inspect[Reviewer inspects source snippets and policy clauses]
  copilot -->|No| action{Reviewer chooses a next step}
  inspect --> action
  action -->|Record a decision| decision[Save action and rationale through the API]
  decision --> status[Workspace shows effective status and audit history]
  status --> review
  action -->|Add a transaction| transaction[Save a synthetic ledger entry through the API]
  transaction --> review
  action -->|Continue review| review
```

Missing document and billing anomaly flags are derived in the browser from synthetic
claim details and available extraction results. Flag resolutions stay in that browser.
Copilot suggestions never change a claim, and transaction entries never initiate payment.

Database: **Supabase** (hosted Postgres with pgvector). The backend connects to it
directly over Postgres with SQLAlchemy and Alembic, and stores uploaded claim documents in
a private Supabase Storage bucket through the Storage REST API with the service-role key.
No Supabase client SDK is used, and the browser never talks to the database or Storage.

Authentication: **Clerk**. Every dashboard page requires sign-in (`frontend/src/proxy.ts`),
and every `/api/v1` route requires a valid Clerk session token, which the backend verifies
itself against Clerk's public keys (`backend/app/auth.py`). `/health` routes stay public.

## Prerequisites

- Node.js 20.9+ (tested with 22) and npm
- Python 3.12+ (tested with 3.13)
- A Supabase project and its database password
- No Clerk account needed to start: the Clerk CLI can create temporary development keys

No LLM API keys are required. The API starts without a database configured; only
`/health/ready` reports `not_ready` until `DATABASE_URL` is set.

## Setup

From the repository root:

```bash
# 1. Backend
cd backend
python -m venv .venv
# Windows:  .venv\Scripts\activate      macOS/Linux:  source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env     # then set DATABASE_URL (see "Connecting to Supabase")
alembic upgrade head     # creates the schema in your Supabase project
cd ..

# 2. Frontend
cd frontend
npm install
cd ..
```

The API base URL defaults to `http://localhost:8000`; override it in `frontend/.env.local`.

### Setting up Clerk

1. **Frontend keys.** In `frontend/`, run `npx -y clerk@latest init`. Without a Clerk
   account it creates an unclaimed development application and writes
   `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` to `frontend/.env.local`.
   To use your own Clerk application instead, put its keys there (Clerk dashboard →
   API keys).
2. **Backend key.** Add the same publishable key to `backend/.env`:
   ```
   CLERK_PUBLISHABLE_KEY=pk_test_...   # value of NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY
   ```
   It is public, not a secret. The API uses it to find your Clerk instance and verify
   session tokens. The backend never needs `CLERK_SECRET_KEY`. Without it, `/api/v1`
   returns 503 with a message saying what to set.
3. **Allowed origins.** Tokens are only accepted when their `azp` (the site that requested
   them) is in `CLERK_AUTHORIZED_PARTIES`, which defaults to `CORS_ORIGINS`. Make sure the
   address you open the dashboard at is listed there.
4. **Claim the app** (optional, when you want to keep it): run
   `npx -y clerk@latest auth login` in `frontend/`. Unclaimed development apps are
   temporary.

Restart the backend after editing `backend/.env`. Next.js picks up `.env.local` changes
on its own.

### Connecting to Supabase

1. In the Supabase dashboard, open your project and click **Connect**.
2. Copy the **Session pooler** connection string. It looks like
   `postgresql://postgres.<project-ref>:[YOUR-PASSWORD]@aws-<n>-<region>.pooler.supabase.com:5432/postgres`.
   Copy the host exactly: `aws-<n>` is a cluster index, not something to guess.
3. Paste it as `DATABASE_URL` in `backend/.env` and replace `[YOUR-PASSWORD]` with the
   database password (reset it under Database settings if needed). Percent-encode
   special characters in the password.
4. Run `alembic upgrade head`, start the API, and check that
   `http://localhost:8000/health/ready` returns `"status": "ready"`.

#### Document uploads (Supabase Storage)

Migration 0002 creates a **private** bucket named `claim-documents` (20 MB per file;
PDF, JPEG, PNG, and TIFF only). To let the API write to it, add the following to `backend/.env`:

```
SUPABASE_URL=https://<project-ref>.supabase.co          # Project settings → API → Project URL
SUPABASE_SERVICE_ROLE_KEY=...                          # Project settings → API keys → service_role / secret key
```

The service-role key is a **secret** that bypasses RLS. Keep it in `backend/.env` only and
never put it in the frontend. Without these settings, the document endpoints return 503
with a message saying what to set. If the migration ran somewhere without a `storage`
schema (plain Postgres), create the bucket by hand in Storage → New bucket, keeping it
private.

Why the session pooler: it works on IPv4 networks (the direct `db.<ref>.supabase.co` host
is IPv6-only unless you buy the IPv4 add-on), and it supports prepared statements and DDL,
so one URL serves both the API and migrations. On IPv6 you may use the direct connection
string instead. The app disables prepared statements, so the transaction pooler (port
6543) also works, but session mode is the recommended default.

Connections use `sslmode=require` by default. For full certificate verification, download
the CA from Database settings and set `DATABASE_SSLMODE=verify-full` and
`DATABASE_SSLROOTCERT=<path>`.

## Run

In two terminals:

```bash
# Backend: http://localhost:8000  (interactive docs at /docs, OpenAPI at /openapi.json)
cd backend && uvicorn app.main:app --reload

# Frontend: http://localhost:3000
cd frontend && npm run dev
```

The dashboard loads demo claims from the backend. If the backend is down, it shows an
error state with a retry button.

### Guided demo

Sign in, open **AI copilot**, and choose **Start a two minute walkthrough**. It opens a
synthetic claim, offers a sample question, and shows how to inspect cited evidence before
you review the claim yourself. A configured LLM provider is required for live answers.
The walkthrough never changes a claim automatically.

### API

| Method | Path                  | Purpose                                                        |
| ------ | --------------------- | -------------------------------------------------------------- |
| GET    | `/health`             | Liveness. Always 200 while the process is up; no DB access.    |
| GET    | `/health/ready`       | Readiness. 200 when the DB is reachable, `vector` is installed, and migrations ran; else 503 with the reason. |
| GET    | `/api/v1/claims/demo` | Fixed set of synthetic claims (typed `DemoClaimsResponse`). **Requires** `Authorization: Bearer <Clerk session token>`; 401 without a valid one. |
| GET    | `/api/v1/claims/{claim_number}/chat` | Load this reviewer's private chat history, newest 50 messages by default; supports `limit` and `offset`. |
| POST   | `/api/v1/claims/{claim_number}/chat` | Ask a claim question (up to 2,000 characters); streams a complete answer and checked citations as server sent events. Saves only after the answer and citations are validated. |
| DELETE | `/api/v1/claims/{claim_number}/chat` | Delete this reviewer's chat history for the claim. 204. |
| GET    | `/api/v1/claims/{claim_number}/documents` | Documents uploaded to a claim, newest first. |
| POST   | `/api/v1/claims/{claim_number}/documents` | Upload **one** file (multipart: `file`, `kind` = `bill` \| `discharge_summary` \| `prescription` \| `policy`). PDF/JPG/PNG/TIFF, contents checked against the extension, max 20 MB. 201, or 413 / 415 / 422 / 404 with a readable `detail`. |
| DELETE | `/api/v1/claims/{claim_number}/documents/{id}` | Remove an uploaded document, its stored file, and its extraction. 204. |
| GET    | `/api/v1/claims/{claim_number}/extractions` | Extraction for every uploaded document: `status` (`not_started` \| `queued` \| `running` \| `done` \| `unreadable` \| `not_configured` \| `failed`), `detail`, and fields with value, page, snippet, confidence, `state` (`extracted` \| `uncertain` \| `not_found`), reason, and any review. |
| POST   | `/api/v1/claims/{claim_number}/documents/{id}/extraction` | Read the document again (202). 409 if it's already being read, or if reviewed fields would be replaced and `?force=true` isn't set. |
| PATCH  | `/api/v1/claims/{claim_number}/extracted-fields/{field_id}` | Review a field: `{"action": "correct" \| "confirm" \| "mark_uncertain" \| "clear", "value"?, "note"?}`. The original `value` is never changed; a correction goes in `corrected_value`. |
| GET    | `/api/v1/claims/{claim_number}/coverage-checks` | Policy coverage checks against the sample policy CC-DEMO-2026 (`backend/app/coverage/policies/`). Each check has an `outcome` (`consistent` \| `potential_issue` \| `needs_information` \| `conflict` \| `not_applicable`), the exact clause, the evidence used with its source, uncertainty, and `routing` (`needs_review` \| `reviewed` \| `none`). Checks never decide coverage. |
| PUT    | `/api/v1/claims/{claim_number}/coverage-checks/{rule_id}/review` | Mark a check as reviewed: `{"note": "..."}` (required, at most 500 characters). Doesn't change the outcome. The review goes stale when the evidence changes. |
| DELETE | `/api/v1/claims/{claim_number}/coverage-checks/{rule_id}/review` | Remove a check's review. 204. |
| GET    | `/api/v1/decisions` | List reviewer decisions, newest first; optional `claim_number` filter. |
| POST   | `/api/v1/decisions` | Record a reviewer decision: `{"claim_number": "...", "action": "approve" \| "request_info" \| "reject", "rationale": "..."}`. Requires a rationale of at most 1,000 characters, attributes the signed-in reviewer, and updates the claim's effective status. |
| GET    | `/api/v1/transactions` | Paginated transaction list; optional `type`, `status`, `claim_number`, `from_date`, and `to_date` filters. |
| GET    | `/api/v1/claims/{claim_number}/transactions` | Paginated claim history, newest first, with optional `type` and `status` filters and status-aware totals. |
| POST   | `/api/v1/transactions` | Add a synthetic ledger entry with a source/reference; validates the claim and currency. This records data only and never initiates a payment. |

Uploading a document starts its extraction in the background. Only PDFs with selectable
text are read. Images and scans are recorded as `unreadable` with a reason, since there's no OCR.
A rule-based reader and the configured LLM both read the text. A value is
`extracted` only when the LLM's verbatim quote is found in the document and nothing
contradicts it. Otherwise it is `uncertain` with a reason, or `not_found` with no value.
Extraction never makes coverage decisions.

To call `/api/v1` from `/docs`, click **Authorize** and paste a session token. In the
browser console of the signed-in dashboard, `await window.Clerk.session.getToken()` gives
one (it is valid for 60 seconds).

## Migrations

Alembic reads the connection from `DATABASE_URL` (never from `alembic.ini`) and uses the
same SSL settings as the API.

```bash
cd backend
alembic upgrade head                              # apply all migrations
alembic downgrade -1                              # roll back one
alembic revision --autogenerate -m "add thing"    # new migration from model changes
alembic check                                     # fail if models and migrations drift
```

Migration 0003 adds `document_extractions` and `extracted_fields`, with the same RLS
lockdown. Migration 0007 adds private reviewer chat conversations and messages, also
with RLS enabled and direct `anon` and `authenticated` access revoked. The initial migration:

- enables the `vector` extension in Supabase's `extensions` schema, so embeddings can live
  in the same database later (column type `extensions.vector(n)`);
- creates `claims`, with a `CHECK (is_synthetic)` constraint that rejects any row not
  marked as synthetic demo data. No seed data is included;
- turns on row-level security (RLS) for `claims` and `alembic_version` with no policies,
  and revokes all grants from Supabase's `anon` and `authenticated` roles. These tables
  live in the `public` schema, which Supabase can expose through its Data API; this keeps
  them unreachable with the publishable key. The backend connects as `postgres`, which
  bypasses RLS. Every future table in `public` should do the same.

Manage the schema only through Alembic. Changes made in the Supabase table editor show up
as drift in `alembic check`.

## Environment variables

Real values go in git-ignored files. Only `.env.example` templates may be committed
(the root and frontend `.gitignore` files ignore `.env` and `.env.*` except `.env.example`).

**Backend** (`backend/.env`)

| Variable               | Default                 | Notes |
| ---------------------- | ----------------------- | ----- |
| `ENVIRONMENT`          | `local`                 | `local` \| `test` \| `staging` \| `production` |
| `DATABASE_URL`         | *(unset)*               | Supabase session pooler string. **Secret** (contains the DB password). `postgresql://` is rewritten to the psycopg 3 driver automatically |
| `DATABASE_SSLMODE`     | `require`               | `require` \| `verify-full` (needs `DATABASE_SSLROOTCERT`) \| `verify-ca` \| `prefer` \| `disable` |
| `DATABASE_SSLROOTCERT` | *(empty)*               | Path to the Supabase CA certificate |
| `CORS_ORIGINS`         | `http://localhost:3000,http://127.0.0.1:3000` | Comma-separated browser origins allowed to call the API |
| `CLERK_PUBLISHABLE_KEY` | *(unset)*              | Same value as the frontend's `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`. Public. Required for `/api/v1` (503 without it) |
| `CLERK_AUTHORIZED_PARTIES` | *(= `CORS_ORIGINS`)* | Comma-separated origins accepted in a token's `azp` claim |
| `SUPABASE_URL`         | *(unset)*               | Project URL, for document storage. Required for upload endpoints (503 without it) |
| `SUPABASE_SERVICE_ROLE_KEY` | *(unset)*          | **Secret.** Service-role key used server-side to write to the private bucket |
| `STORAGE_BUCKET`       | `claim-documents`       | Storage bucket for uploads (created by migration 0002) |
| `LLM_PROVIDER`         | `none`                  | `openai_compatible` or `openai` for extraction and claim chat. `none` = AI features report "isn't set up". `anthropic` / `azure_openai` aren't supported yet |
| `LLM_MODEL`            | *(empty)*               | Model identifier for the chosen provider |
| `LLM_API_KEY`          | *(empty)*               | **Secret.** Never commit. Optional for a local Ollama |
| `LLM_BASE_URL`         | *(empty)*               | OpenAI-compatible base URL (the app appends `/chat/completions`). Required for `openai_compatible` |
| `LLM_TIMEOUT_SECONDS`  | `30`                    | |
| `LLM_MAX_INPUT_CHARS`  | `60000`                 | Caps document text and the chat evidence context sent to the model |

The LLM settings are a provider-neutral boundary (`app/config.py`, `LLMSettings`). Document
extraction and claim chat use one OpenAI-compatible adapter, so free-tier APIs work through
configuration alone, for example:

```
# Groq (free tier)
LLM_PROVIDER=openai_compatible
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_MODEL=llama-3.3-70b-versatile
LLM_API_KEY=...

# Google Gemini (free tier, OpenAI-compatible endpoint)
LLM_PROVIDER=openai_compatible
LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
LLM_MODEL=gemini-2.5-flash
LLM_API_KEY=...
```

Upload only synthetic documents. Extraction sends document text to the provider. Claim chat
sends the question and a bounded set of extracted values, snippets, policy clauses, and claim
events, not the full document text. Answers cite the available evidence, and reviewers make
all claim decisions and changes.
`/health` reports `llm_configured: false` until a provider and model are set.

**Frontend** (`frontend/.env.local`)

| Variable                   | Default                 | Notes |
| -------------------------- | ----------------------- | ----- |
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:8000` | Inlined into the browser bundle at build time; never put secrets here (no DB URL, no Supabase secret key) |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | *(written by `clerk init`)* | Public Clerk key |
| `CLERK_SECRET_KEY` | *(written by `clerk init`)* | **Secret.** Server-side only; never prefix with `NEXT_PUBLIC_` |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | `/sign-in`, `/sign-up` | Written to `frontend/.env` by `clerk init`; non-secret |

## Tests and checks

```bash
# Backend
cd backend
pip install -e ".[dev]"   # install test and lint tools
pytest              # health, readiness, config, auth, demo-claims tests; no database or Clerk needed
ruff check .        # lint
ruff format --check .

# Frontend
cd frontend
npm run lint
npm run typecheck
npm run build
```

Backend tests substitute the database probe, so they run without Supabase or a
`backend/.env`. One test points the real probe at a closed port to confirm readiness
fails cleanly with a 503.
