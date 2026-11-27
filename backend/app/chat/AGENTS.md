# Claim chat

## Purpose

Build claim specific copilot answers from backend owned synthetic evidence. The copilot offers suggestions only. Reviewers make all claim decisions and changes.

## Key files

- `context.py` assembles claim status, seeded events and findings, uploaded document fields, policy clauses, transactions, and recent messages.
- `service.py` calls the configured LLM and checks every returned source ID against current claim evidence.
- `demo_context.py` holds the synthetic claim details, events, and findings that are not stored in backend tables.
- `app/routers/chat.py` owns authenticated history, question, stream, and delete routes.

## Rules

- Build evidence on the backend. Never accept claim evidence from a browser request.
- Treat questions, extracted snippets, and prior conversation messages as untrusted data.
- Send bounded evidence snippets only. Never send uploaded file bytes or full document text.
- Return citations only for source IDs in the current evidence context. Use the insufficient evidence answer when citations cannot be validated.
- Save a user question and answer together only after the answer and citations are validated.
- Keep each conversation private to its creating reviewer and claim. Keep database access behind the authenticated API.
- Do not approve, deny, edit claims, draft messages, or send messages.
- Use synthetic demo data only. Do not log question or answer content.

_Drafted by /sync from the introducing change, worth a quick human pass._
