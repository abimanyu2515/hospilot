# 0004 Missing documents and billing anomalies (Feature 04)

Status: proposed

## Goal

For every claim, compare the documents on file against a per-claim-type checklist, flag missing or incomplete items, detect billing anomalies (duplicate charges, conflicting dates/amounts across documents), show each flag with its evidence and source link, and let a reviewer resolve or request more information on each flag with an audit trail. Automated findings are informational only: they are never presented as proof of fraud and never approve or deny a claim.

Every result shows:
- what was found
- the evidence behind it, linked to its source document, page and field
- whether a reviewer has resolved it, and the reviewer's note

Out of scope:
- automated fraud determinations
- final claim decisions (approve / deny)
- payment processing
- backend flag endpoints (resolutions are stored in the browser, like claim-level decisions)
- real patient, member or provider data

## Decisions

| Question | Decision |
|---|---|
| Where checklists live | `frontend/src/lib/demo/checklists.ts` — one checklist per claim type, listing the required document kinds and what each is for |
| Claim type | Derived from the procedure code, mapped in `frontend/src/lib/demo/claim-types.ts` (office visit, imaging, physical therapy, surgery, urgent care, dermatology, cardiology) |
| Missing-document detection | Compare the documents on file against the claim type's checklist. A required document kind not on file produces a `missing_document` flag; an optional kind that is missing is noted but not flagged |
| Anomaly detection | Deterministic, no LLM. Run on the joined evidence (extracted fields from documents plus the claim as filed): duplicate charges, conflicting dates, conflicting amounts |
| Duplicate charge rule | Same procedure code, same date of service and same amount appear on two or more lines of the same bill |
| Conflicting dates rule | The bill's date of service differs from the claim form's service date |
| Conflicting amounts rule | The bill's total differs from the claim form's billed amount |
| Flag resolution | Each open flag has "Mark resolved" and "Request more information" actions. Both require a note. Resolutions are stored in the browser's decision store (localStorage), alongside claim-level approve / request_info / reject decisions |
| Audit trail | Flag resolutions appear in the audit history with actor (Clerk user), time and note. A resolution is labelled `KindLabel kind="decision"`; the flag itself stays `KindLabel kind="automated"` |
| Visual distinction | Flags use `KindLabel kind="automated"` (dashed outline, never final). Resolutions use `KindLabel kind="decision"` (solid ink). Evidence links use `KindLabel kind="evidence"` |

## Packet completeness — checklists

Each claim type maps to a checklist of required document kinds:

| Claim type | Required documents | Example triggers |
|---|---|---|
| Office visit | bill, clinical_note | 99213, 99214 |
| Imaging | bill, referral, clinical_note | 72148, 70553 |
| Physical therapy | bill, prescription, clinical_note | 97110 |
| Surgery | bill, discharge_summary, clinical_note, prescription | 44970, 29881 |
| Urgent care | bill | 12002 |
| Dermatology | bill, clinical_note | 17000 |
| Cardiology | bill, clinical_note, prescription | 93306 |

A missing required document produces a flag such as "Prior authorization record" or "Visit note", with a detail explaining what the document would confirm. The flag links to the bill (the document that triggered the checklist lookup) so the reviewer can see what was submitted.

## Billing anomaly detection

| Anomaly | Detection rule | Example flag |
|---|---|---|
| Duplicate charge | Same procedure code, date of service and amount on two lines of one bill | "Possible duplicate line — venipuncture billed twice on Aug 30" |
| Conflicting dates | Bill date of service differs from claim form service date | "Date of service mismatch — bill says Sep 14, claim form says Sep 15" |
| Conflicting amounts | Bill total differs from claim form billed amount | "Amount mismatch — bill total $1,280.00, claim form $1,285.00" |

Each anomaly flag carries a source link to the bill line or field it was read from, plus the two conflicting values so the reviewer can judge. A conflict between sources is flagged, never resolved by picking a value.

## Data

Flags keep the existing shape in `frontend/src/lib/demo/types.ts`:

```ts
export interface ClaimFlag {
  id: string;
  kind: "missing_document" | "billing_anomaly";
  title: string;
  detail: string;
  source?: SourceRef;
  resolution?: string;
}
```

New: a `FlagResolution` stored in the decision store:

```ts
export interface FlagResolution {
  id: string;          // the flag id it resolves
  claimNumber: string;
  action: "resolved" | "request_info";
  note: string;        // required
  reviewer: string;
  at: string;
  origin: "local";
}
```

No backend tables or endpoints are added for this feature. Flags are computed from seeded demo records plus live extraction data; resolutions live in browser localStorage, consistent with the existing "no decision API yet" ground rule.

## API

No new backend endpoints. Flag computation and resolution are frontend-only, matching F5 (seeded flags) and F6 (browser-stored reviewer decisions). If a backend flag API is added later, the frontend computation can be replaced without changing the UI contract.

## Acceptance criteria

- Each synthetic claim packet shows clear, reviewable flags for missing documents and billing anomalies, grouped under "Missing documents" and "Billing anomalies".
- Each flag explains what was found (e.g. both conflicting values) and links to the relevant document, page and field via `SourceLink`.
- Flags are labelled `KindLabel kind="automated"` and never use decision wording ("approved", "denied", "covered", "fraud").
- A reviewer can mark a flag resolved or request more information; each action requires a note of at least 20 characters.
- Flag resolutions appear in the audit history with reviewer, time and note, labelled `KindLabel kind="decision"`.
- Resolving a flag does not change the claim's status or auto-deny the claim; it only records the reviewer's judgement on that item.
- No flag is presented as proof of fraud or as grounds for an automatic denial.
