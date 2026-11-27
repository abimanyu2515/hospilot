"""Automated reading of uploaded claim documents.

Pipeline: `text` (PDF text layer, per page) -> `rules` (label-anchored patterns) and
`llm` (structured output from the configured provider) -> `reconcile` (cross-check
the two against the document text) -> `service` (persist, never raise).

Nothing here decides coverage. It only reads what a document says, with the page and
quote it came from, and flags what it couldn't read confidently.
"""
