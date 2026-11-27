# 0003 Policy coverage checks (Feature 03, tracker F14)

Status: built (2026-11-28). Not yet run against real Supabase or viewed in a browser.

## Goal

Check each claim against a sample policy's structured rules: waiting periods, exclusions, network status and sub-limits, plus the coverage period. A check uses the claim details extracted from uploaded documents and the claim as filed. Missing or conflicting information is flagged, never guessed.

Every result shows:
- the outcome
- the exact policy clause
- the evidence behind it, linked to its source
- any uncertainty

A check that is ambiguous or potentially adverse is routed to a reviewer. Nothing approves or denies a claim.

Out of scope:
- final claim decisions
- payment processing
- interpreting policy wording that isn't in the configured rules

## Decisions

| Question | Decision |
| --- | --- |
| Where the rules live | `backend/app/coverage/policies/cc-demo-2026.json`, validated by pydantic in `app/coverage/policy.py`. It holds the plan, the clauses (exact quotes), synthetic enrollments (coverage start per member), a synthetic provider directory and the rules. The checks use only the wording in this file. |
| How checks run | They are deterministic and use no LLM. They are worked out on every `GET`, so they always reflect the latest extraction and reviewer corrections. Results are not stored. |
| Evidence | Extracted fields from `done` extractions (a reviewer's correction wins), the as-filed claim (`DEMO_CLAIMS`), and the plan's own records (enrollment, provider directory). |
| Seeded demo checks | Removed. The "Policy checks" section shows only API results. |
| Reviewer routing | A reviewer saves an acknowledgement with a required note (`coverage_check_reviews`). It never changes the outcome. It stores the check's evidence fingerprint and goes stale when the evidence changes. |

## Outcomes

| Outcome | UI label | Meaning | Routed to a reviewer |
| --- | --- | --- | --- |
| `consistent` | No issue found | The evidence is consistent with the rule | Only if there is uncertainty |
| `potential_issue` | Possible issue | The rule may apply against the claim | Always |
| `needs_information` | Information missing | A needed fact is missing, or the rule depends on something the evidence can't show (for example "for cosmetic reasons") | Always |
| `conflict` | Sources disagree | A needed fact differs between sources | Always |
| `not_applicable` | Doesn't apply | The rule's codes aren't on the claim | Never |

## Evidence status

| Status | When |
| --- | --- |
| `confirmed` | A document or the plan's records support the value, and nothing disagrees |
| `unconfirmed` | The value is only on the claim form |
| `uncertain` | The document reading is `uncertain`, marked uncertain by a reviewer, or below 0.75 confidence (and not confirmed or corrected) |
| `conflict` | Two sources give different values. For codes, the claim form's code isn't among the document codes |
| `missing` | No source has it |

The note of an uncertain or unconfirmed fact becomes an uncertainty line on the check. Documents that are still being read add a line to every check, so they route even consistent results. Unreadable uploads are named in the response's `notes`.

## Rules in the sample policy (CC-DEMO-2026)

| Rule | Type | Clause |
| --- | --- | --- |
| Coverage period | `coverage_period` | 1.2 |
| General waiting period, 30 days, waived for injury codes S/T (a reviewer confirms the injury was accidental) | `waiting_period` | 2.1 |
| Knee arthroscopy, 12 months | `waiting_period` | 2.3 |
| Cosmetic procedures | `exclusion` | 8.1(a) |
| Skin lesion removal "when done for cosmetic reasons" | `exclusion` with `condition` | 8.1(c) |
| Out-of-network providers, except emergency care | `network` | 9.2(a) |
| Advanced imaging, $1,000 per claim | `sub_limit` | 10.4 |
| Physical therapy, $250 per visit | `sub_limit` | 10.6 |

## API

- `GET /api/v1/claims/{cn}/coverage-checks` returns these fields:
  - `checks[]` with `outcome`, `explanation`, `clause`, `evidence[]` (facts with candidates and source links), `uncertainty[]`, `needs_review`, `routing` (`needs_review | reviewed | none`) and `review`
  - `needs_review`
  - `pending_documents`
  - `notes`
  - `notice`
- `PUT /api/v1/claims/{cn}/coverage-checks/{rule_id}/review` with `{note}` returns 200 and the check. It returns 404 for an unknown rule, and 422 for an empty note or one over 500 characters.
- `DELETE /api/v1/claims/{cn}/coverage-checks/{rule_id}/review` returns 204.

## Acceptance criteria

- Every demo claim gets 8 checks, each with an exact clause, an explanation and its evidence.
- DEMO-0002 imaging over the sub-limit shows a possible issue. With the ambiguous bill uploaded, the service date is uncertain (both values named), the total is "only on the claim form", and both checks need a reviewer.
- DEMO-0005 skin lesion exclusion shows information missing, because the purpose isn't in the documents.
- DEMO-0006 falls inside the general waiting period, DEMO-0007 is out of network (the emergency exception is named), and DEMO-0008 falls inside the knee arthroscopy waiting period. Each shows a possible issue.
- A missing or conflicting fact never yields "No issue found".
- A saved review persists, goes stale when the evidence changes, and is labelled `KindLabel kind="decision"`.
- No check result uses decision wording ("approved", "denied", "covered").
