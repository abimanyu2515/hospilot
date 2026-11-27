# 0002 Document extraction (Feature 02, tracker F13)

Status: built (2026-11-28). Not yet run against a real LLM provider.

## Goal

Read the text of uploaded bills, discharge summaries, prescriptions, and policies. Structure the key fields for each document type, and show every value with its source document, page, snippet, and a confidence estimate. A reviewer can correct, confirm, or flag a field before later checks use it. Values that are unreadable or uncertain are flagged, never guessed.

Out of scope: coverage decisions, medical-necessity assessment, and automated approval or denial.

## Decisions

| Question | Decision |
| --- | --- |
| How fields are read | Two readers run together: a rule reader (label-anchored patterns) and an LLM. The LLM is **required**: with `LLM_PROVIDER=none`, the extraction is recorded as `not_configured` and its message names the settings to set. |
| Provider | Free-tier APIs, through one OpenAI-compatible chat-completions adapter on `httpx` (Groq, Gemini's OpenAI-compatible endpoint, OpenRouter, Ollama, OpenAI). `anthropic` and `azure_openai` aren't supported yet. |
| Images and scans | Recorded as `unreadable` with a reason. No OCR, no vision. Only PDFs with a text layer are read, so every snippet can be checked against real text. |
| Corrections | Stored in the backend database. The original extracted value is never overwritten. |
| When it runs | It's a FastAPI background task after upload. It can be re-run from stored bytes. |

## Confidence

The LLM must return a verbatim quote for each value. A reading counts as verified when the quote is in the page text (ignoring whitespace and case) and the value appears in the quote.

| Situation | Confidence | State |
| --- | --- | --- |
| Verified LLM reading, rules agree | 0.95 | extracted |
| Verified LLM reading, rules found nothing | 0.80 | extracted |
| Rules found the same value, but the LLM quote doesn't match | 0.80 | extracted |
| Only the rules found it | 0.60 | uncertain |
| The readers disagree, or the document gives several values | 0.50 | uncertain |
| The LLM value can't be traced to the text | 0.30 | uncertain |
| Neither reader found it | 0 | not_found (no value) |

The bands match the UI: 0.90 and above is high, 0.75 and above is medium, anything lower is low.

## Data

- `document_extractions`: one row per document, deleted with the document (cascade). Its status is one of queued, running, done, unreadable, not_configured or failed; the API also reports `not_started`. It also stores a readable `detail`, the page count and the model.
- `extracted_fields`: one row per field and position, so lists have one row per code. Each row stores the value, page, snippet, confidence, state and reason, plus `rule_value` and `llm_value`, and the review columns: `review`, `corrected_value`, `review_note`, `reviewed_by` and `reviewed_at`.
- Both tables have RLS enabled, with `anon` and `authenticated` revoked.

## API

- `GET /api/v1/claims/{cn}/extractions`
- `POST /api/v1/claims/{cn}/documents/{id}/extraction[?force=true]`. Returns 409 while the document is being read, or when reviewed fields would be replaced and `force` isn't set.
- `PATCH /api/v1/claims/{cn}/extracted-fields/{id}` with `{action: correct | confirm | mark_uncertain | clear, value?, note?}`.

## Acceptance criteria

- Uploading a demo document from `backend/demo-documents/` produces reviewable structured fields, each with a page, a snippet and a confidence value.
- The ambiguous demo bill shows the service date as uncertain, naming both values, and the total as not found.
- The PNG shows "No readable text" with a next step.
- With no LLM configured, each upload says extraction isn't set up and what to set. No fields appear.
- A correction persists across reloads, and the original value stays visible next to it. Reviewer input is labelled with `KindLabel kind="decision"`.
- Nothing in extraction uses coverage-decision wording.
