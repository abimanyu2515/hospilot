# ClearClaim workspace UI progress tracker

This file tracks feature-by-feature progress of the ClearClaim workspace UI build. Every status, change, file and verification entry below is updated only from reports sent by the implementing session; nothing is marked done or verified unless that session reports it.

## Ground rules

- Use synthetic demo data only.
- Reuse the existing API (`GET /api/v1/claims/demo`, Clerk-protected) and do not invent backend behaviour.
- Reviewer decisions are stored in the browser only, because there is no decision API yet.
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
| F12 | Claim packet upload: real uploads with per-file type, progress, retry; files listed on the claim | Done (not run end to end: Supabase Storage keys not set, migration 0002 not applied) | 2026-11-27 |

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
- Added a browser-only decision store (localStorage), because the API has no decision endpoint.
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
- Counts use the effective status, so local reviewer decisions are included.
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
- Timeline merging record events and local decisions, with actor type labels.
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
- Audit history lists seeded and local decisions, newest first, with reviewer (Clerk user's name), time and rationale.

Files
- frontend/src/components/claim/reviewer-actions.tsx
- frontend/src/components/workspace/claims-provider.tsx (recordDecision)
- frontend/src/lib/demo/decision-store.ts

Verification
- Lint and typecheck pass.
- Not yet viewed in a browser.

Notes / limitations
- Decisions are stored in this browser's localStorage only, and the UI says so, because the API has no decision endpoint.

### F7 Patient-friendly status

Status: Done (browser check pending in F11)

Changes
- "Status in plain language" card ("What the member sees about this claim") covering what's covered, what's missing (or "Nothing. We have what we need."), who acts next with the next step, and why it may take longer.
- A local decision updates it in plain language (approved: payment being processed; rejected: you can appeal within 180 days; information requested: who was asked and when).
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
- /activity page with a feed merging every claim's timeline and decisions made in this browser, newest first, grouped by day.
- Filter toggles (aria-pressed): All activity / Submissions / Automated checks / Reviewer actions.
- Each entry shows time, actor, what happened, a kind label (Submission / Automated check / Reviewer decision) and a link to the claim.
- Local decisions show their rationale and "Saved in this browser".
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
  - Decisions saved in this browser: a count plus "Clear saved decisions" with an inline confirmation.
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

Status: Done (not run end to end: Supabase Storage keys not set, migration 0002 not applied)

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
- Migration 0002 renders as offline SQL (`alembic upgrade 0001:0002 --sql`). It has not been applied.
- Frontend: lint, typecheck and `next build` pass.
- Not yet run against real Supabase Storage or viewed in a browser.

Notes / limitations
- `backend/.env.example` was not updated, because the session couldn't access it. Add the three new variables there.
- Uploaded files can't be previewed or downloaded yet. Contents are not extracted.
