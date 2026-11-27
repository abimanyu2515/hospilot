# ClearClaim workspace UI progress tracker

This file tracks feature-by-feature progress of the ClearClaim workspace UI build. Every status, change, file and verification entry below is updated only from reports sent by the implementing session; nothing is marked done or verified unless that session reports it.

## Ground rules

- Use synthetic demo data only.
- Reuse the existing API (`GET /api/v1/claims/demo`, Clerk-protected) and do not invent backend behaviour.
- Reviewer decisions are saved through the authenticated API and always require a human reviewer.
- Uploads go to the upload API (F12): files in a private Supabase Storage bucket, metadata in `claim_documents`. Only synthetic or sample documents may be uploaded.
- Automated findings are never presented as coverage decisions.
- Evidence, automated findings and reviewer decisions are visually distinct.

## Summary

| # | Feature | Status | Last updated |
| --- | --- | --- | --- |
| F1 | App shell: top navigation (brand mark, Dashboard / Claims / Upload Documents / Activity, active state, mobile menu) and profile menu (Profile, Settings, Sign out) | Done (browser check pending in F11) | 2026-11-27 |
| F2 | Data layer: extended synthetic claims from the API, shared claims provider, synthetic claim-detail records | Done (verification pending final checks in F11) | 2026-11-27 |
| F3 | Dashboard: overview, status counts, recent claims, "Upload claim documents" action | Done (browser check pending in F11) | 2026-11-27 |
| F4 | Claims list: search and filters; status, current owner, pending action, last update | Done (browser check pending in F11) | 2026-11-27 |
| F5 | Claim details: documents, extracted information with source references and confidence, policy checks with clause citations, missing-document and billing-anomaly flags, timeline | Done (browser check pending in F11) | 2026-11-27 |
| F6 | Reviewer actions: Approve / Request information / Reject with required rationale, plus audit history | Done (browser check pending in F11) | 2026-11-27 |
| F7 | Patient-friendly status: what's covered, what's missing, who acts next, why it may be delayed | Done (browser check pending in F11) | 2026-11-27 |
| F8 | Upload documents page | Done (browser check pending in F11) | 2026-11-27 |
| F9 | Activity page | Done (browser check pending in F11) | 2026-11-27 |
| F10 | Profile and Settings pages | Done (browser check pending in F11) | 2026-11-27 |
| F11 | Quality pass: empty / loading / error states, keyboard access, responsive checks, lint, typecheck, build, tests | Planned | 2026-11-27 |
| F12 | Claim packet upload: real uploads with per-file type, progress, retry; files listed on the claim | Done (storage connection verified; full upload flow browser check pending) | 2026-11-28 |
| F13 | Document extraction: text from uploaded PDFs, fields per document type with page, snippet and confidence, reviewer corrections | Done (migration verified; extraction browser flow pending) | 2026-11-28 |
| F14 | Policy coverage checks: sample policy rules (coverage period, waiting periods, exclusions, network, sub-limits) checked against extracted and as-filed evidence, with clause, evidence, uncertainty and reviewer routing | Done (migration verified; browser check pending) | 2026-11-28 |
| F15 | Missing documents and billing anomalies: claim-type checklists, missing-document detection, billing anomaly detection (duplicate charges, conflicting dates/amounts), flag resolution UI (mark resolved / request info with required note), audit trail for flag resolutions, all frontend-only with browser localStorage storage | Done (browser check pending) | 2026-11-28 |
| F16 | Claim transactions: synthetic server-side ledger, filtered API, attributable entry creation, claim totals, status-aware amounts, and claim-detail history | Done (automated checks pass; browser check pending) | 2026-11-28 |
| F17 | AI Copilot Chat: claim specific answers grounded in cited evidence, private reviewer history, and suggested next steps | Done (live synthetic chat citation and migration verified; browser check pending) | 2026-11-28 |

## Feature log

### F1 App shell

Status: Done (browser check pending in F11)

Changes
- New (workspace) route group layout wrapping all workspace pages in the shared ClaimsProvider.
- Sticky top navigation with a brand mark (ink form box, drop-out red corner tick, checkmark) and links Dashboard / Claims / Upload Documents / Activity; active state via `aria-current="page"` plus a blue underline.
- The nav reads the pathname inside a Suspense boundary with a no-active-state fallback, as Next 16 cache components require for dynamic routes.
- Below the md breakpoint, links collapse into a menu button (`aria-expanded`, closes on Escape and on navigation).
- "Skip to content" link.
- Profile menu (avatar from Clerk or initials) following the WAI-ARIA menu-button pattern (arrow keys, Home/End, Escape returns focus, outside click closes), with Profile (/profile), Settings (/settings) and Sign out (Clerk signOut, redirects to /sign-in).
- Footer stating all data is synthetic and automated checks are never coverage decisions.
- Shared UI added: PageHeader, Panel, loading / error / empty states, a WithClaims wrapper, and KindLabel, which marks evidence ("From documents", drop-out red outline), automated findings ("Automated check", dashed outline) and reviewer decisions (solid ink).
- Removed the previous single-page dashboard (src/app/page.tsx, src/components/review-workspace.tsx).

Files
- frontend/src/app/(workspace)/layout.tsx
- frontend/src/components/shell/brand-mark.tsx
- frontend/src/components/shell/nav-links.ts
- frontend/src/components/shell/top-nav.tsx
- frontend/src/components/shell/profile-menu.tsx
- frontend/src/components/ui/page-header.tsx
- frontend/src/components/ui/states.tsx
- frontend/src/components/ui/kind-label.tsx
- Removed: frontend/src/app/page.tsx, frontend/src/components/review-workspace.tsx

Verification
- Lint and typecheck pass.
- Not yet viewed in a browser.

Notes / limitations
-

### F2 Data layer

Status: Done (verification pending final checks in F11)

Changes
- Added 5 synthetic claims to the existing `GET /api/v1/claims/demo` (8 total, covering all 5 statuses: DEMO-0004 approved, DEMO-0005 denied, DEMO-0006 in review, DEMO-0007 received, DEMO-0008 needs info).
- Added frontend synthetic claim-detail records keyed by claim number: documents, extracted fields with source references and confidence, policy checks citing fictional "ClearClaim Demo Health Plan" policy CC-DEMO-2026 clauses, flags, timeline, seeded reviewer decisions, and plain-language patient status.
- Added a shared ClaimsProvider that fetches claims once with the Clerk token and joins them with the detail records.
- Reviewer decisions initially used browser localStorage; they now use the authenticated API and are saved on the server (see F6).
- The UI labels the API status "denied" as "Rejected" to match the Reject action.

Files
- backend/app/routers/claims.py
- backend/tests/test_claims.py
- backend/tests/test_auth.py
- frontend/src/lib/demo/types.ts
- frontend/src/lib/demo/records.ts
- frontend/src/lib/demo/decision-store.ts
- frontend/src/components/workspace/claims-provider.tsx
- frontend/src/lib/claims.ts

Verification
- Backend: pytest 32 passed; ruff clean.
- Frontend checks not yet run.

Notes / limitations
- All providers, reviewers (Priya Nair, Marcus Osei, Dana Whitfield), the plan and its clauses are fictional.
- ICD-10-CM descriptions are public text.
- CPT codes are shown without descriptors (AMA-licensed).

### F3 Dashboard

Status: Done (browser check pending in F11)

Changes
- Dashboard at / with an "Upload claim documents" primary action (links to /upload).
- Claim overview with a proportional status bar plus a legend giving counts per status (each links to /claims?status=...), the number of open claims and the total billed on open claims.
- "Recently updated" list (5 most recent: claim number, status, provider, last update, next action, linking to claim details).
- "Open flags": unresolved missing-document and billing-anomaly flags on open claims, linking to the claim's flags section.
- Counts use the effective status, including server-saved reviewer decisions.
- Empty state when there are no claims.

Files
- frontend/src/app/(workspace)/page.tsx
- frontend/src/components/workspace/dashboard-overview.tsx

Verification
- Lint and typecheck pass.
- Not yet viewed in a browser.

Notes / limitations
-

### F4 Claims list

Status: Done (browser check pending in F11)

Changes
- /claims page with search (claim number, provider, member reference, procedure or diagnosis code).
- Status filter (all 5 statuses, labelled Received / In review / Needs info / Approved / Rejected) and Owner filter (Anyone, Unassigned, each reviewer).
- Filters are kept in the URL (`?q=`, `?status=`, `?owner=`), so dashboard status links open pre-filtered; search text is held in local state so typing doesn't lag.
- Results show "Showing X of Y claims" (aria-live), "Clear filters", and an empty state when nothing matches.
- Table from md up (claim number + provider, status, owner, pending action, last update, billed); cards on small screens.
- Sorted by last update, newest first.

Files
- frontend/src/app/(workspace)/claims/page.tsx
- frontend/src/components/workspace/claims-list.tsx

Verification
- Lint and typecheck pass.
- Not yet viewed in a browser.

Notes / limitations
-

### F5 Claim details

Status: Done (browser check pending in F11)

Changes
- /claims/[claimNumber] as a client view reading useParams inside Suspense, per Next 16 cache components.
- Header with claim number, status, owner, pending action, last update; a key explaining the three information kinds.
- "As filed" form sheet (CMS-1500 box numbers) with the stage track.
- Documents: bill, discharge summary, prescription, policy, clinical note, referral; pages, sender, received date; note that previews aren't available in the demo.
- Extracted information, marked "From documents": each value shows a source link (document, page, position) that jumps to the document, plus a confidence band (High >= 90%, Medium >= 75%, Low with "Check against the source") as text, percentage and meter.
- Policy checks, marked "Automated check": result (Check passed / Check failed / Needs a reviewer), explanation, and the exact quoted clause with section and page link into the plan document, plus the line "they don't decide coverage".
- Flags, marked "Automated check" and grouped into missing documents and billing anomalies, with source links and reviewer resolution notes.
- Timeline merging record events and server-saved reviewer decisions, with actor type labels.
- Not-found and no-record empty states.
- Removed the old claim-sheet.tsx (replaced by claim/claim-form.tsx).

Files
- frontend/src/app/(workspace)/claims/[claimNumber]/page.tsx
- frontend/src/components/claim/claim-detail-view.tsx
- frontend/src/components/claim/claim-form.tsx
- frontend/src/components/claim/section.tsx
- frontend/src/components/claim/documents-section.tsx
- frontend/src/components/claim/source-link.tsx
- frontend/src/components/claim/evidence-section.tsx
- frontend/src/components/claim/policy-checks.tsx
- frontend/src/components/claim/flags-section.tsx
- frontend/src/components/claim/timeline-section.tsx
- frontend/src/lib/demo/labels.ts
- Removed: claim-sheet.tsx

Verification
- Lint and typecheck pass.
- Not yet viewed in a browser.

Notes / limitations
-

### F6 Reviewer actions

Status: Done (browser check pending in F11)

Changes
- "Reviewer decision" panel marked "Human decision", with the line "Automated checks inform this decision. Only a reviewer makes it."
- Radio group (Approve / Request information / Reject, each with a plain explanation) and a required rationale (minimum 20 characters, live counter).
- Validation errors are linked with aria-describedby, and focus moves to the first problem.
- After submitting, a confirmation is announced and focused (e.g. "Rejected. The decision is in the audit history below.").
- Action names stay consistent from button to audit entry (Approve > Approved, Request information > Requested information, Reject > Rejected).
- Approve / Request information / Reject set the effective status to approved / needs info / rejected everywhere (dashboard, list).
- Claims already approved or rejected show that no decision is open.
- Audit history lists seeded and server-saved decisions, newest first, with reviewer, time and rationale.

Files
- frontend/src/components/claim/reviewer-actions.tsx
- frontend/src/components/workspace/claims-provider.tsx (recordDecision)
- frontend/src/lib/demo/decision-store.ts

Verification
- Lint and typecheck pass.
- Not yet viewed in a browser.

Notes / limitations
- Decisions are recorded on the server (`POST /api/v1/decisions`) and attributed to the signed-in Clerk reviewer; they appear in each claim's audit history and drive its effective status everywhere in the workspace.

### F7 Patient-friendly status

Status: Done (browser check pending in F11)

Changes
- "Status in plain language" card ("What the member sees about this claim") covering what's covered, what's missing (or "Nothing. We have what we need."), who acts next with the next step, and why it may take longer.
- A server-saved reviewer decision updates it in plain language (approved: payment being processed; rejected: you can appeal within 180 days; information requested: who was asked and when).
- It never mentions automated checks.

Files
- frontend/src/components/claim/patient-status.tsx

Verification
- Lint and typecheck pass.
- Not yet viewed in a browser.

Notes / limitations
-

### F8 Upload documents page

Status: Done (browser check pending in F11)

Changes
- /upload page with a prominent notice: "Uploading isn't connected yet. You can choose and check files here, but they stay in this browser and aren't sent anywhere."
- Claim picker (preselects via `?claim=`), document type select (bill, discharge summary, prescription, policy, clinical note, referral), and a drag-and-drop zone plus "Choose files" button.
- Chosen files are listed with type and size and can be removed.
- Validation: PDF/JPG/PNG/TIFF only, max 20 MB, no empty files.
- The Upload button is disabled and described by the notice ("Available once the upload API exists").
- Side panel "What this claim needs" lists the selected claim's open missing-document flags and links to the claim.

Files
- frontend/src/app/(workspace)/upload/page.tsx
- frontend/src/components/workspace/upload-form.tsx

Verification
- Lint, typecheck and production build (next build) pass; /upload prerenders as static.
- Not yet viewed in a browser.

Notes / limitations
- No upload API exists, so nothing is sent.

### F9 Activity page

Status: Done (browser check pending in F11)

Changes
- /activity page with a feed merging every claim's timeline and server-saved decisions, newest first, grouped by day.
- Filter toggles (aria-pressed): All activity / Submissions / Automated checks / Reviewer actions.
- Each entry shows time, actor, what happened, a kind label (Submission / Automated check / Reviewer decision) and a link to the claim.
- Reviewer decisions show their rationale and are saved to the server.
- Empty state per filter.

Files
- frontend/src/app/(workspace)/activity/page.tsx
- frontend/src/components/workspace/activity-feed.tsx

Verification
- Lint, typecheck and production build (next build) pass; /activity prerenders as static.
- Not yet viewed in a browser.

Notes / limitations
-

### F10 Profile and Settings pages

Status: Done (browser check pending in F11)

Changes
- /profile renders Clerk's UserProfile (path routing, inside Suspense).
- /settings has three panels:
  - Connection: live checks of the existing public endpoints `GET /health` and `/health/ready`, showing API reachability and environment, database, pgvector, migrations, and whether an AI provider is configured (when it isn't: "Not configured (automated checks shown are demo data)"), with a "Check again" button.
  - Reviewer decisions: a note that decisions are saved to the server and attributed to the signed-in reviewer.
  - Account: a link to Profile.

Files
- frontend/src/app/(workspace)/profile/[[...profile]]/page.tsx
- frontend/src/app/(workspace)/settings/page.tsx
- frontend/src/components/workspace/settings-panels.tsx

Verification
- Lint, typecheck and production build (next build) pass; /settings prerenders as static, /profile/[[...profile]] as partial prerender.
- Not yet viewed in a browser.

Notes / limitations
-

### F11 Quality pass

Status: Planned

Changes
-

Files
-

Verification
-

Notes / limitations
-

### F12 Claim packet upload

Status: Done (storage connection verified; full upload flow browser check pending)

Changes
- Backend: `POST/GET /api/v1/claims/{claim_number}/documents` and `DELETE .../{id}`, behind Clerk auth. There is one file per request.
- Server-side validation: PDF/JPG/PNG/TIFF by extension, with magic bytes that must match the extension, at most 20 MB, not empty, one of 4 kinds (bill, discharge summary, prescription, policy), and a known claim. Errors carry a readable `detail`.
- Files go to a private Supabase Storage bucket `claim-documents` via the REST API and the service-role key. Metadata goes to the new `claim_documents` table (RLS on, API roles revoked). If the database write fails, the stored object is deleted. On delete, the row is kept if Storage fails.
- Migration 0002 creates the table and the bucket. The bucket step is skipped when the `storage` schema is absent.
- New settings `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `STORAGE_BUCKET`. Without them, upload endpoints return 503. CORS now allows POST and DELETE.
- Upload page:
  - Per-file document type, defaulting from the top select.
  - Per-file states: ready, waiting, uploading (progress bar and %), uploaded (with a link to the claim), failed (message, Retry, Remove).
  - At most 10 files per batch, 2 uploads at a time, and a live summary.
  - A warning before leaving the page mid-upload.
  - An "Uploaded to <claim>" panel.
  - The notice now says to use synthetic or sample documents only.
- Claim details: the Documents section shows for every claim. It merges seeded record documents with uploads, groups them by type, and lets you remove uploads with an inline confirmation.

Files
- backend/app/config.py, main.py, models.py, schemas.py
- backend/app/documents.py, storage.py, routers/documents.py (new)
- backend/alembic/versions/0002_claim_documents.py (new)
- backend/tests/test_documents.py (new)
- backend/pyproject.toml (httpx is now a runtime dependency; python-multipart added)
- frontend/src/lib/api.ts, claims.ts, use-claim-documents.ts (new)
- frontend/src/components/workspace/upload-form.tsx
- frontend/src/components/claim/documents-section.tsx, claim-detail-view.tsx
- README.md

Verification
- Backend: pytest 53 passed (21 new); ruff check and ruff format are clean.
- Migration 0002 is applied in the configured database. The live Storage client completed a synthetic PDF upload, read, and delete check.
- Frontend: lint, typecheck and `next build` pass.
- Browser verification of the full upload flow remains pending.

Notes / limitations
- Uploaded files can't be previewed or downloaded yet. Contents are not extracted.

### F13 Document extraction

Status: Done (migration verified; extraction browser flow pending)

Spec: docs/specs/0002-document-extraction.md

Changes
- Backend: every upload queues an extraction, which runs as a background task after the response is sent.
  - Text: PDFs are read page by page with pypdf. Images, scans, password-protected and damaged PDFs are recorded as `unreadable`, with a reason. There is no OCR.
  - Two readers run on the text. The rule reader uses label-anchored patterns for dates, money, ICD-10 and CPT/HCPCS codes, IDs and text. The LLM reader returns a value, page and verbatim quote for each field.
  - Reconciliation:
    - A verified LLM reading (its quote is in the text and the value is in the quote) that the rules agree with is 0.95, extracted.
    - A verified LLM reading the rules didn't find is 0.80.
    - A value only the rules found is 0.60, uncertain.
    - When the readers disagree, or the document gives two values, it is 0.50, uncertain.
    - A value whose quote isn't in the text is 0.30, uncertain.
    - When nothing is found, the field is `not_found` with no value.
  - Field catalog per kind (bill, discharge summary, prescription, policy): claim number, member reference, provider, dates, diagnosis and procedure codes, amounts, medication details, plan details.
  - LLM: one OpenAI-compatible chat-completions adapter on httpx, so free-tier APIs (Groq, Gemini's OpenAI-compatible endpoint, OpenRouter, Ollama) work through `LLM_*` settings. The LLM is required. With `LLM_PROVIDER=none`, the status is `not_configured` with setup instructions. Provider errors (key, model, 429 free-tier limit, timeout) become readable messages.
  - New routes:
    - `GET /claims/{cn}/extractions`
    - `POST /claims/{cn}/documents/{id}/extraction`, which re-runs. It returns 409 before replacing reviewed fields unless `force=true`.
    - `PATCH /claims/{cn}/extracted-fields/{id}`, which corrects, confirms, marks uncertain or clears. The original value is kept.
  - Deleting a document also deletes its extraction. CORS now allows PATCH. `DocumentStorage.get` was added, along with a `get_session_factory` dependency.
  - Migration 0003 creates `document_extractions` and `extracted_fields`, with RLS on and `anon`/`authenticated` revoked.
- Frontend: a new "Extracted from uploads" section on every claim, with one block per uploaded document.
  - Each block shows a status line: waiting, reading (polls every 3 s), the number of values and how many need a look, no readable text, not set up, or failed. It has a Run again button, and asks before replacing reviews.
  - Each field shows its value, or "Not found in this document"; the snippet with the value highlighted; the source file and page; the confidence band; the reason it's uncertain; and a "Needs a look" text badge.
  - Correct, Confirm, Mark uncertain (with an optional note) and Undo review are available on each field. A corrected value shows a "Corrected by you" `KindLabel kind="decision"` and keeps the original next to it.
  - The Documents list shows each upload's extraction status, linked to its block. The seeded section is renamed "Extracted information (demo record)". The upload panel says files are read automatically.
- Synthetic demo documents are in `backend/demo-documents/`, generated by `backend/scripts/make_demo_documents.py` with a built-in text-PDF writer.
  - Clean bills, a prescription, a discharge summary and a policy, all matching `DEMO_CLAIMS`.
  - An ambiguous bill with two service dates and no total.
  - A PNG that shows the unreadable state.

Files
- backend/app/extraction/ (new: catalog, text, values, rules, llm, reconcile, service, demo_pdf)
- backend/app/routers/extraction.py (new), routers/documents.py, config.py, db.py, storage.py, models.py, schemas.py, main.py
- backend/alembic/versions/0003_document_extraction.py (new)
- backend/scripts/make_demo_documents.py and backend/demo-documents/ (new)
- backend/tests/conftest.py (the shared SQLite and fake-storage fixtures moved here), test_documents.py, test_extraction_reading.py, test_extraction_reconcile.py, test_extraction_llm.py and test_extraction_api.py (all new except test_documents.py)
- backend/pyproject.toml (pypdf added)
- frontend/src/lib/api.ts, use-claim-extractions.ts (new)
- frontend/src/components/claim/extraction-section.tsx (new), claim-detail-view.tsx, documents-section.tsx, evidence-section.tsx
- frontend/src/components/workspace/upload-form.tsx
- README.md, backend/AGENTS.md, docs/specs/0002-document-extraction.md (new)

Verification
- Backend: pytest 132 passed (79 new). ruff check and ruff format are clean.
- Migration 0003 is applied in the configured database. `alembic check` reports no model drift.
- The pipeline was run in-process over every demo document with a stand-in model:
  - the clean documents come out extracted at 0.95
  - the ambiguous bill flags the service date as uncertain (two values) and the total as not found
  - the PNG is unreadable
- Frontend: lint, typecheck and `next build` pass.
- The full upload and extraction flow has not been run in a browser.

Notes / limitations
- Extraction sends document text to the configured provider. Upload synthetic documents only.
- There is no OCR or vision, so images and scans can't be read.
- Background tasks run in the API process. A run cut off by a restart shows as failed ("interrupted") after 10 minutes and can be run again.

### F14 Policy coverage checks

Status: Done (migration verified; browser check pending)

Spec: docs/specs/0003-policy-coverage-checks.md

Changes
- Sample policy CC-DEMO-2026 is now structured config in `backend/app/coverage/policies/cc-demo-2026.json`, validated by pydantic. It holds:
  - the plan year
  - 8 clauses with exact quotes
  - synthetic enrollments (coverage start per member)
  - a synthetic provider directory
  - 8 rules: the coverage period, a general 30-day waiting period (waived for injury codes), a 12-month waiting period for knee arthroscopy, cosmetic and skin-lesion exclusions (the second applies only "for cosmetic reasons"), network status, and imaging and physical therapy sub-limits
- Evidence comes from three sources: extracted fields (a reviewer's correction wins), the claim as filed, and the plan's records. Each fact is confirmed, only on the claim form, uncertain, in conflict, or missing. A conflict or a gap is never resolved by picking a value.
- Checks are deterministic and use no LLM. They are worked out on every request, with these outcomes:
  - No issue found
  - Possible issue
  - Information missing
  - Sources disagree
  - Doesn't apply

  Each check carries an explanation with the numbers, the clause, the evidence with source links, and uncertainty lines. Possible issues, missing information, conflicts, and consistent results with uncertainty all go to a reviewer.
- New routes: `GET /claims/{cn}/coverage-checks`, and `PUT`/`DELETE /claims/{cn}/coverage-checks/{rule_id}/review`. A review needs a note. It never changes the outcome. It goes stale when the evidence fingerprint changes. CORS now allows PUT.
- Migration 0004 creates `coverage_check_reviews`, with RLS on and `anon`/`authenticated` revoked.
- Frontend: the "Policy checks" section now comes from the API and shows for every claim.
  - Routed checks are listed first, with a "Needs a reviewer" badge.
  - Each check shows the quoted clause, "What's uncertain", and an "Evidence used" list. Document evidence is marked "From documents", links to its extraction block, and shows its confidence. Each fact shows its status.
  - "Mark as reviewed" takes a required note. The review shows as `KindLabel kind="decision"`, with Undo and a stale warning.
  - Checks that don't apply are collapsed at the end.
  - The checks reload when an extraction finishes or a field is reviewed.
- Removed the seeded checks: `checks`/`CLAUSES` in records.ts, `PolicyCheck`/`ClauseCitation` in types.ts, and `CHECK_RESULT` in labels.ts.

Files
- backend/app/coverage/ (new: policy, evidence, rules, policies/cc-demo-2026.json)
- backend/app/routers/coverage.py (new), main.py, models.py, schemas.py
- backend/alembic/versions/0004_coverage_check_reviews.py (new)
- backend/pyproject.toml (the policy JSON added as package data)
- backend/tests/test_coverage_policy.py, test_coverage_evidence.py, test_coverage_rules.py and test_coverage_api.py (all new)
- frontend/src/lib/api.ts, use-coverage-checks.ts (new)
- frontend/src/components/claim/policy-checks.tsx (rewritten), claim-detail-view.tsx
- frontend/src/lib/demo/records.ts, types.ts, labels.ts
- README.md, backend/AGENTS.md, docs/specs/0003-policy-coverage-checks.md (new)

Verification
- Backend: pytest 204 passed (72 new). ruff check and ruff format are clean.
- Migration 0004 is applied in the configured database. `alembic current` reports 0007 (head), and `alembic check` reports no model drift.
- In-process run over all 8 demo claims:
  - DEMO-0002: over the imaging sub-limit
  - DEMO-0005: information missing on the conditional skin-lesion exclusion
  - DEMO-0006: inside the general waiting period
  - DEMO-0007: out of network, with the emergency exception named
  - DEMO-0008: inside the knee arthroscopy waiting period
  - The rest show no issue.
- With the ambiguous DEMO-0002 bill uploaded (fake LLM), the service date is uncertain and the total shows as only on the claim form. Both checks are routed.
- Frontend: lint, typecheck and `next build` pass.
- Browser verification remains pending.

Notes / limitations
- With no uploads, every fact is only on the claim form, so every applicable check asks for a reviewer. That is intended: nothing is confirmed by a document.
- An ambiguous document field (two values in one document) shows as uncertain with both values named, not as "Sources disagree", because extraction stores one value plus a reason.
- The sub-limit per visit assumes one visit per claim, and the check says so.
- The seeded timeline entries ("Policy checks: Ran 2 checks...") are synthetic history and weren't changed. They can disagree with the live checks.

### F15 Missing documents and billing anomalies

Status: Done (browser check pending)

Changes
- Added `frontend/src/lib/demo/claim-types.ts`: maps procedure codes to claim types (office visit, imaging, physical therapy, surgery, urgent care, dermatology, cardiology).
- Added `frontend/src/lib/demo/checklists.ts`: one checklist per claim type listing required document kinds and what each confirms.
- Added `frontend/src/lib/demo/flag-computation.ts`: deterministic flag computation for missing documents (checklist comparison) and billing anomalies (duplicate charges, conflicting dates, conflicting amounts). No LLM.
- Added `frontend/src/lib/demo/flag-resolution-store.ts`: browser localStorage store for `FlagResolution` objects (resolved / request_info with required note, reviewer, timestamp).
- Added `FlagResolution` interface to `frontend/src/lib/demo/types.ts`.
- Rewrote `frontend/src/components/claim/flags-section.tsx`: flags grouped under "Missing documents" and "Billing anomalies", each flag labelled `KindLabel kind="automated"`, evidence links labelled `KindLabel kind="evidence"`, "Mark resolved" / "Request more information" actions with a required note (minimum 20 characters), resolutions shown with `KindLabel kind="decision"`.
- Updated `frontend/src/components/claim/reviewer-actions.tsx`: `AuditHistory` now also renders flag resolutions alongside reviewer decisions, all labelled `KindLabel kind="decision"`.
- Updated `frontend/src/components/claim/claim-detail-view.tsx`: computes flags from documents + extraction + claim as filed, merges with seeded flags (dedupe by id), passes claim number and flag resolutions to child components.
- Flags never use decision wording ("approved", "denied", "covered", "fraud"). Resolving a flag does not change the claim's status or auto-deny it.

Files
- frontend/src/lib/demo/claim-types.ts (new)
- frontend/src/lib/demo/checklists.ts (new)
- frontend/src/lib/demo/flag-computation.ts (new)
- frontend/src/lib/demo/flag-resolution-store.ts (new)
- frontend/src/lib/demo/types.ts (FlagResolution added)
- frontend/src/components/claim/flags-section.tsx (rewritten)
- frontend/src/components/claim/reviewer-actions.tsx (AuditHistory extended)
- frontend/src/components/claim/claim-detail-view.tsx (flag computation wired in)
- progress-tracker.md

Verification
- Lint passes.
- Typecheck passes.
- Production build (next build) passes.
- Not yet viewed in a browser.

Notes / limitations
- Flag computation runs client-side on seeded demo records plus live extraction data.
- Duplicate charge detection works when extracted fields include per-line procedure code, date, and amount values; seeded flags cover cases where line-item structure isn't available.
- Flag resolutions remain in this browser's localStorage. Claim decisions use the authenticated server API.
- The seeded timeline entries in records.ts are synthetic history and aren't updated by the new flag computation.

### F16 Claim transactions

Status: Done (automated checks pass; browser check pending)

Changes
- Added a Clerk-protected transaction ledger with paginated, type/status/date/claim filters, claim-specific history, and synthetic append-only entry creation.
- Claim-specific history is paginated and returns status-aware totals across the complete ledger; source references are required for new entries.
- Added claim-detail totals that keep recorded, estimated, and pending amounts separate; missing totals are shown as unavailable rather than zero.
- Added the claim-detail entry form and filters. Recording an entry does not initiate a payment or contact a financial account.

Verification
- Backend transaction tests, Ruff, frontend lint, typecheck, and production build.

Notes / limitations
- Claim summary totals are shown in the claim currency. Transaction creation rejects a different currency.
- Outstanding is calculated only when recorded approved and insurer-payment amounts are both available; patient responsibility is not treated as a payment.
- No transaction seed rows are installed; reviewers can add synthetic entries from the claim detail.
- A dedicated global transactions page and browser verification remain follow-ups.

### F17 AI Copilot Chat

Status: Done (live synthetic chat citation and migration verified; browser check pending)

Changes
- Added a Clerk protected chat API with claim evidence assembled on the backend, validated source IDs, an unsupported answer fallback, private paginated history, and history deletion.
- Saved each complete question and answer pair to one reviewer owned claim conversation. Chat cannot change a claim or send a message.
- Added one dedicated `/copilot` route with a claim selector, private chat history, clearly labeled suggestions, and links back to cited claim evidence. Claim detail pages link to the copilot with that claim selected.
- Added a two minute synthetic claim walkthrough and expandable source text for citations, including policy wording and document snippets.
- Reused the configured LLM provider. Chat sends bounded claim evidence and recent conversation turns, not uploaded document text.

Files
- backend/app/chat/
- backend/app/routers/chat.py
- backend/alembic/versions/0007_ai_copilot_chat.py
- frontend/src/components/claim/chat-panel.tsx
- frontend/src/lib/api.ts

Verification
- Backend tests, Ruff, frontend lint, typecheck, and production build pass. A live synthetic chat question returned a validated citation. Migration 0007 is applied and `alembic check` reports no model drift.
- Browser verification remains pending.

Notes / limitations
- Configure the existing LLM settings to enable chat. Only synthetic demo data should be sent to the configured provider.
- Suggestions are not coverage decisions. Reviewers verify citations and take any next action themselves.
