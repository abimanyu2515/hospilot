# 0005. Claim status tracker

**Date**: 2026-11-28
**Status**: Accepted

## Summary

ClearClaim already shows every claim's status, its owner and next action, a chronological timeline of status changes and key events, and a plain language summary of what the member sees. These pieces were built as F4 Claims list, F5 Claim details, and F7 Patient friendly status. Automated checks stay visually separate from reviewer decisions, and no automated finding is ever shown as a coverage decision. Nothing new needs to be built.

## Context

A claims reviewer must open any claim and see at a glance where it sits, who holds it, what happens next, and why. A member watching a demo needs the same information in plain words without insurance jargon. Automated extraction and coverage checks inform the review but must never be mistaken for a final decision. The spec documents the already built behavior rather than proposing a change.

## Requirements

User stories:
- As a claims reviewer, I want to see each claim's status, owner, pending action, and last update so I know what to work on next.
- As a claims reviewer, I want a chronological timeline of status changes and key events so I can review how a claim reached its current state.
- As a member or demo viewer, I want a plain language summary of what is covered, what is missing, who acts next, and why it may be delayed so I understand the claim without jargon.
- As a reviewer, I want automated findings visually distinct from my own decisions so I do not mistake a check for a coverage decision.

Acceptance criteria:
- **AC-1**: Synthetic claims show an accurate status label, owner, pending action, and last update in both the claims list and the claim detail view.
- **AC-2**: Each claim shows a chronological timeline merging record events and reviewer decisions, newest first, with actor type labels.
- **AC-3**: Each claim shows a plain language summary covering what is covered, what is missing, who acts next, what happens next, and any delay reason.
- **AC-4**: Automated findings are labelled "Automated check" and reviewer decisions are labelled "Human decision", and automated checks never read as coverage decisions.
- **AC-5**: Plain language updates reflect only recorded claim events and recorded reviewer decisions, never implying a decision that was not made.

## Options considered

Options considered were not documented at decision time. This spec documents work already completed in F4 Claims list, F5 Claim details, and F7 Patient friendly status.

## Decision

Chosen option: Track claim status and present patient-friendly updates using the existing claims list, claim detail view, timeline, and patient status card. All values are computed at read time from the claim record, the demo detail record, and recorded reviewer decisions; nothing is stored as a derived field.

**Implementation skills**: none

## Rationale

The codebase already models status as a small fixed set (received, in_review, needs_info, approved, denied) with a stage track from Received to In review to Decided, so a separate state machine was unnecessary. Computing pending action and next step at read time from the status avoids stale derived fields, which the feature design rules warn against. Keeping automated findings and human decisions visually distinct through KindLabel protects the acceptance criterion that AI never makes final decisions. No new API, database table, or environment variable was needed because the feature reads from the existing demo claims API and frontend demo records.

## Feature design

Data model sketch:
- `WorkspaceClaim` (in `frontend/src/lib/demo/types.ts`): claim number, provider, member reference, service date, codes, billed amount, currency, API status, `effectiveStatus` (API status overridden by the latest recorded reviewer decision), `pendingAction`, `updatedAt`, `detail` (owner, documents, extracted fields, flags, timeline, decisions, patient status), and `decisions` (seed and local, newest first).
- `TimelineEvent`: timestamp, actor (type and name), text.
- `PatientStatus`: covered text, missing list, next actor, next step, optional delay reason.
- `ReviewerDecision`: id, claim number, action, rationale, reviewer, timestamp, origin (seed or local).

State transitions:
- received → in_review → needs_info → approved or denied, mapped to stage track Received → In review → Decided. "Needs info" shows as paused In review. A recorded reviewer decision sets effective status to approved, needs info, or rejected (the API value "denied" is labelled "Rejected" in the UI).

API surface:
| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| /api/v1/claims/demo | GET | Clerk token | claim list | bearer | 401, 403, 503 |
| /api/v1/claims/{cn}/coverage-checks | GET | Clerk token, claim number | checks, policy, needs review count | bearer | 401, 404, 503 |
| /api/v1/decisions | GET/POST | Clerk token, claim number, action, rationale | decision list or created decision | bearer | 401, 404, 422 |

Value sourcing:
| Action | Value produced / displayed | Source |
|---|---|---|
| Show status badge | status label, badge color | `effectiveStatus` from `claims.ts` STATUS map |
| Show owner and next action | owner name, pending action sentence | `detail.owner`, `detail.pendingAction`, `STATUS[status].nextAction` |
| Show last update | short date string | `updatedAt` via `formatShortDate` |
| Render timeline | timestamp, actor, text, local flag | `detail.timeline` events plus recorded `ReviewerDecision` entries |
| Render plain language status | covered, missing, next actor, next step, delay | `detail.patient`, overridden by the latest recorded local decision |
| Label information kind | evidence / automated / decision badge | `KindLabel` by information kind |

Key invariants:
- Automated findings are never shown as coverage decisions; each kind is visually distinct.
- A claim's effective status reflects only recorded reviewer decisions; no decision is implied without being made.
- All claim data is synthetic; nothing on screen suggests real patients or real AI output.

Security model:
- Every `/api/v1` route requires a signed-in Clerk session token; `/health` routes stay public.
- Reviewer decisions are attributed to the signed-in Clerk reviewer (`sub`) and are reviewable in each claim's audit history.
- Synthetic demo data only; no real patient, member, or provider data.

Configuration required:
- None. No new environment variables or credentials beyond the existing Clerk token and `NEXT_PUBLIC_API_BASE_URL`.

Critical test scenarios:
- Happy path: open a claim detail view and confirm status, owner, pending action, timeline, and plain language summary all render accurately, verifies AC-1, AC-2, AC-3.
- Failure case: a claim with no detail record shows an empty state instead of crashing, verifies AC-1, AC-3.
- Auth/permission: an unsigned-in request to `/api/v1/claims/demo` returns 401, verifies AC-4's boundary that the backend only serves signed-in reviewers.

## Build plan

No new build tasks remain. The feature ships through the completed features:

1. F4 Claims list: status filters, owner filter, pending action per claim, satisfies AC-1.
2. F5 Claim details: timeline merging record events and reviewer decisions, satisfies AC-2.
3. F7 Patient-friendly status: plain language card updated by recorded decisions, satisfies AC-3.
4. F6 / Feature 05 Reviewer actions: KindLabel distinctions and audit trail, satisfies AC-4 and AC-5.

All build tasks were verified with lint, typecheck, and production build passing; browser check is pending in F11 quality pass.

## Consequences

Positive:
- Reviewers see one consistent status, owner, next action, and timeline across the queue and the claim detail, with no tab switching.
- Members see plain language updates that never imply an unmade decision.

Negative / tradeoffs:
- Decisions were previously stored in browser localStorage only; they are now recorded on the server via the decision API (Feature 05), which adds a database dependency to the workspace.
- The seeded timeline entries in the demo records are synthetic history and can disagree with live coverage checks; this was accepted as a known demo limitation.

Neutral:
- No new database table, API route (beyond the Feature 05 decision API already added), or environment variable was introduced for this feature.

## Follow-up

- [ ] Browser check for F4, F5, F6, F7 in the F11 quality pass.

## References

Project sources:
- `AGENTS.md` (root): review decision rules, KindLabel distinctions, synthetic-data-only rule.
- `frontend/src/lib/claims.ts`: status labels, next actions, stage track.
- `frontend/src/components/workspace/claims-list.tsx`: owner, pending action, last update per claim.
- `frontend/src/components/claim/timeline-section.tsx`: chronological timeline with actor labels.
- `frontend/src/components/claim/patient-status.tsx`: plain language member summary.
- `frontend/src/components/claim/claim-detail-view.tsx`: assembles evidence, checks, flags, timeline, reviewer actions.
- `design.md`: writing rules, status colors, plain language requirement.

Practices & standards:
- Automated findings never presented as coverage decisions; evidence, automated findings, and reviewer decisions visually distinct.
- Sentence case, plain verbs, no exclamation marks; name things as a reviewer would.
- Computing derived values at read time rather than storing them.
