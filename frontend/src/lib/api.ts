// Typed client for the ClearClaim FastAPI backend.
// Mirrors backend/app/schemas.py; keep the two in sync.

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000"
).replace(/\/+$/, "");

export type ClaimStatus =
  | "received"
  | "in_review"
  | "needs_info"
  | "approved"
  | "denied";

export interface ClaimSummary {
  claim_number: string;
  member_reference: string;
  provider_name: string;
  service_date: string; // ISO date
  procedure_code: string;
  diagnosis_code: string;
  billed_amount: string; // decimal serialized as string to keep exact cents
  currency: string;
  status: ClaimStatus;
  is_synthetic: true;
}

export interface DemoClaimsResponse {
  claims: ClaimSummary[];
  total: number;
  is_demo_data: true;
  notice: string;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * @param token Clerk session token. The backend rejects /api/v1 calls without it.
 */
export async function fetchDemoClaims(
  token: string,
  signal?: AbortSignal,
): Promise<DemoClaimsResponse> {
  const url = `${API_BASE_URL}/api/v1/claims/demo`;
  let response: Response;
  try {
    response = await fetch(url, {
      signal,
      cache: "no-store",
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(`Can't reach the ClearClaim API at ${API_BASE_URL}.`);
  }
  if (!response.ok) {
    throw new ApiError(await describeFailure(response), response.status);
  }
  return (await response.json()) as DemoClaimsResponse;
}

async function describeFailure(response: Response): Promise<string> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    // Not JSON; fall through to the status-based message.
  }
  return failureMessage(response.status, response.statusText, body);
}

function failureMessage(status: number, statusText: string, body: unknown): string {
  // FastAPI errors carry a human-readable `detail`; prefer it when present.
  const detail =
    body && typeof body === "object" && "detail" in body && typeof body.detail === "string"
      ? body.detail
      : undefined;
  if (status === 401) {
    return detail ?? "The API didn't accept your sign-in. Sign out and back in, then try again.";
  }
  if (status === 413) {
    return detail ?? "Files must be 20 MB or smaller. Split or compress the file and try again.";
  }
  return detail ?? `The API responded with ${status}${statusText ? ` ${statusText}` : ""}.`;
}

// --- Claim documents ---------------------------------------------------------

/** Document types the upload API accepts. Mirrors DocumentKind in backend/app/schemas.py. */
export type UploadKind = "bill" | "discharge_summary" | "prescription" | "policy";

export const UPLOAD_KINDS: UploadKind[] = ["bill", "discharge_summary", "prescription", "policy"];

export interface UploadedDocument {
  id: string;
  claim_number: string;
  kind: UploadKind;
  original_filename: string;
  content_type: string;
  size_bytes: number;
  /** Clerk user id of the uploader. */
  uploaded_by: string;
  created_at: string; // ISO datetime
}

export interface ClaimDocumentsResponse {
  documents: UploadedDocument[];
  total: number;
}

function documentsUrl(claimNumber: string) {
  return `${API_BASE_URL}/api/v1/claims/${encodeURIComponent(claimNumber)}/documents`;
}

async function authedFetch(url: string, token: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      cache: "no-store",
      headers: { ...init.headers, Authorization: `Bearer ${token}` },
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw new ApiError(`Can't reach the ClearClaim API at ${API_BASE_URL}.`);
  }
  if (!response.ok) throw new ApiError(await describeFailure(response), response.status);
  return response;
}

export async function listClaimDocuments(
  token: string,
  claimNumber: string,
  signal?: AbortSignal,
): Promise<ClaimDocumentsResponse> {
  const response = await authedFetch(documentsUrl(claimNumber), token, { signal });
  return (await response.json()) as ClaimDocumentsResponse;
}

export async function deleteClaimDocument(
  token: string,
  claimNumber: string,
  documentId: string,
): Promise<void> {
  await authedFetch(`${documentsUrl(claimNumber)}/${encodeURIComponent(documentId)}`, token, {
    method: "DELETE",
  });
}

/**
 * Uploads one file. Uses XMLHttpRequest because fetch has no upload-progress
 * events. `onProgress` receives 0–1.
 */
export function uploadClaimDocument(
  token: string,
  claimNumber: string,
  kind: UploadKind,
  file: File,
  { onProgress, signal }: { onProgress?: (fraction: number) => void; signal?: AbortSignal } = {},
): Promise<UploadedDocument> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", documentsUrl(claimNumber));
    xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.responseType = "json";

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(event.loaded / event.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.response as UploadedDocument);
      } else {
        reject(new ApiError(failureMessage(xhr.status, xhr.statusText, xhr.response), xhr.status));
      }
    };
    xhr.onerror = () =>
      reject(new ApiError(`Can't reach the ClearClaim API at ${API_BASE_URL}. Check your connection and retry.`));
    xhr.ontimeout = () => reject(new ApiError("The upload took too long. Retry when your connection is steadier."));
    xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));

    if (signal) {
      if (signal.aborted) return reject(new DOMException("Upload cancelled", "AbortError"));
      signal.addEventListener("abort", () => xhr.abort(), { once: true });
    }

    const form = new FormData();
    form.append("kind", kind);
    form.append("file", file, file.name);
    xhr.send(form);
  });
}

// --- Document extraction -----------------------------------------------------
// Mirrors the extraction models in backend/app/schemas.py.

/** "not_started" means the document was uploaded before extraction existed. */
export type ExtractionStatus =
  | "not_started"
  | "queued"
  | "running"
  | "done"
  | "unreadable"
  | "not_configured"
  | "failed";

export type FieldState = "extracted" | "uncertain" | "not_found";
export type FieldReview = "corrected" | "confirmed" | "marked_uncertain";
export type ReviewAction = "correct" | "confirm" | "mark_uncertain" | "clear";

export interface ExtractedFieldOut {
  id: string;
  document_id: string;
  field_key: string;
  position: number;
  label: string;
  /** What automation read. A review never changes it. */
  value: string | null;
  page: number | null;
  /** The document text the value was read from. */
  snippet: string | null;
  /** 0–1. */
  confidence: number;
  state: FieldState;
  /** Why the field is uncertain or missing. */
  reason: string | null;
  rule_value: string | null;
  llm_value: string | null;
  review: FieldReview | null;
  corrected_value: string | null;
  review_note: string | null;
  /** Clerk user id of the reviewer. */
  reviewed_by: string | null;
  reviewed_at: string | null;
}

export interface DocumentExtraction {
  document_id: string;
  original_filename: string;
  kind: UploadKind;
  status: ExtractionStatus;
  detail: string | null;
  page_count: number | null;
  model: string | null;
  started_at: string | null;
  finished_at: string | null;
  fields: ExtractedFieldOut[];
}

export interface ClaimExtractionsResponse {
  extractions: DocumentExtraction[];
  total: number;
}

function claimUrl(claimNumber: string) {
  return `${API_BASE_URL}/api/v1/claims/${encodeURIComponent(claimNumber)}`;
}

export async function listClaimExtractions(
  token: string,
  claimNumber: string,
  signal?: AbortSignal,
): Promise<ClaimExtractionsResponse> {
  const response = await authedFetch(`${claimUrl(claimNumber)}/extractions`, token, { signal });
  return (await response.json()) as ClaimExtractionsResponse;
}

/** Reads the document again. Without `force`, the API refuses (409) when reviewed fields would be replaced. */
export async function rerunExtraction(
  token: string,
  claimNumber: string,
  documentId: string,
  { force = false }: { force?: boolean } = {},
): Promise<DocumentExtraction> {
  const url = `${documentsUrl(claimNumber)}/${encodeURIComponent(documentId)}/extraction${force ? "?force=true" : ""}`;
  const response = await authedFetch(url, token, { method: "POST" });
  return (await response.json()) as DocumentExtraction;
}

export async function reviewExtractedField(
  token: string,
  claimNumber: string,
  fieldId: string,
  body: { action: ReviewAction; value?: string; note?: string },
): Promise<ExtractedFieldOut> {
  const response = await authedFetch(
    `${claimUrl(claimNumber)}/extracted-fields/${encodeURIComponent(fieldId)}`,
    token,
    { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) },
  );
  return (await response.json()) as ExtractedFieldOut;
}

// --- Coverage checks ---------------------------------------------------------------

/** What a check found. None of these is a coverage decision. */
export type CheckOutcome =
  | "consistent"
  | "potential_issue"
  | "needs_information"
  | "conflict"
  | "not_applicable";
export type CheckRouting = "needs_review" | "reviewed" | "none";
export type RuleType = "coverage_period" | "waiting_period" | "exclusion" | "network" | "sub_limit";
export type EvidenceSource = "document" | "claim_form" | "plan_record";
export type EvidenceStatus = "confirmed" | "unconfirmed" | "uncertain" | "conflict" | "missing";

export interface EvidenceCandidate {
  source: EvidenceSource;
  /** Normalized: ISO dates, amounts with cents, codes in capitals. */
  value: string;
  uncertain: boolean;
  reason: string | null;
  document_id: string | null;
  filename: string | null;
  document_kind: UploadKind | null;
  page: number | null;
  snippet: string | null;
  confidence: number | null;
  field_id: string | null;
  field_state: FieldState | null;
  review: FieldReview | null;
}

export interface EvidenceFact {
  key: string;
  label: string;
  status: EvidenceStatus;
  values: string[];
  note: string | null;
  candidates: EvidenceCandidate[];
}

export interface PolicyClause {
  id: string;
  section: string;
  title: string;
  page: number;
  /** Exact policy wording the check relies on. */
  quote: string;
}

export interface CheckReview {
  note: string;
  reviewed_by: string;
  reviewed_at: string;
  /** The evidence changed after this review. */
  stale: boolean;
}

export interface CoverageCheck {
  rule_id: string;
  type: RuleType;
  title: string;
  outcome: CheckOutcome;
  explanation: string;
  clause: PolicyClause;
  evidence: EvidenceFact[];
  uncertainty: string[];
  /** Ambiguous or potentially adverse: a person must look. */
  needs_review: boolean;
  routing: CheckRouting;
  review: CheckReview | null;
}

export interface CoverageChecksResponse {
  claim_number: string;
  policy: { name: string; number: string };
  checks: CoverageCheck[];
  total: number;
  needs_review: number;
  pending_documents: number;
  notes: string[];
  notice: string;
}

function checksUrl(claimNumber: string, ruleId?: string) {
  const base = `${claimUrl(claimNumber)}/coverage-checks`;
  return ruleId ? `${base}/${encodeURIComponent(ruleId)}/review` : base;
}

export async function listCoverageChecks(
  token: string,
  claimNumber: string,
  signal?: AbortSignal,
): Promise<CoverageChecksResponse> {
  const response = await authedFetch(checksUrl(claimNumber), token, { signal });
  return (await response.json()) as CoverageChecksResponse;
}

/** Marks a check as reviewed. The check's outcome never changes. */
export async function reviewCoverageCheck(
  token: string,
  claimNumber: string,
  ruleId: string,
  note: string,
): Promise<CoverageCheck> {
  const response = await authedFetch(checksUrl(claimNumber, ruleId), token, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ note }),
  });
  return (await response.json()) as CoverageCheck;
}

export async function clearCoverageCheckReview(
  token: string,
  claimNumber: string,
  ruleId: string,
): Promise<void> {
  await authedFetch(checksUrl(claimNumber, ruleId), token, { method: "DELETE" });
}

// --- Reviewer decisions ------------------------------------------------------

/** A decision: approve, request information, or reject. Mirrors DecisionAction in backend/app/schemas.py. */
export type DecisionAction = "approve" | "request_info" | "reject";

export interface DecisionCreate {
  claim_number: string;
  action: DecisionAction;
  rationale: string;
}

export interface DecisionOut {
  id: string;
  claim_number: string;
  action: DecisionAction;
  rationale: string;
  /** Clerk user id of the reviewer who made the decision. */
  reviewer: string;
  at: string; // ISO datetime
  origin: "seed" | "local";
}

function decisionsUrl() {
  return `${API_BASE_URL}/api/v1/decisions`;
}

export async function listReviewerDecisions(
  token: string,
  claimNumber?: string,
  signal?: AbortSignal,
): Promise<DecisionOut[]> {
  const url = new URL(decisionsUrl());
  if (claimNumber) url.searchParams.set("claim_number", claimNumber);
  const response = await authedFetch(url.toString(), token, { signal });
  return (await response.json()) as DecisionOut[];
}

/** Records a reviewer decision on the server. The API attributes it to the signed-in Clerk user. */
export async function createReviewerDecision(
  token: string,
  claimNumber: string,
  body: { action: DecisionAction; rationale: string },
): Promise<DecisionOut> {
  const response = await authedFetch(decisionsUrl(), token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ claim_number: claimNumber, ...body }),
  });
  return (await response.json()) as DecisionOut;
}

// --- Claim transactions ------------------------------------------------------

/** A money movement on a claim: billed charge, insurer payment, patient
 *  responsibility, or adjustment. Mirrors TransactionType in backend/app/schemas.py. */
export type TransactionType = "billed" | "insurer_payment" | "patient_responsibility" | "adjustment";
export type TransactionStatus = "recorded" | "estimated" | "pending";

export interface TransactionOut {
  id: string;
  claim_number: string;
  transaction_type: TransactionType;
  amount: string; // decimal serialized as string to keep exact cents
  currency: string;
  status: TransactionStatus;
  reference: string;
  occurred_at: string; // ISO datetime
  /** Clerk user id of the reviewer who posted it. */
  posted_by: string | null;
  created_at: string; // ISO datetime
}

export interface TransactionSummary {
  billed: TransactionSummaryAmounts;
  approved: TransactionSummaryAmounts;
  paid: TransactionSummaryAmounts;
  outstanding: TransactionSummaryAmounts;
}

export interface TransactionSummaryAmounts {
  recorded: string | null;
  estimated: string | null;
  pending: string | null;
}

export interface TransactionListResponse {
  transactions: TransactionOut[];
  total: number;
}

export interface ClaimTransactionListResponse extends TransactionListResponse {
  summary: TransactionSummary;
}

export interface TransactionCreate {
  claim_number: string;
  transaction_type: TransactionType;
  amount: string;
  currency: string;
  status?: TransactionStatus;
  reference: string;
  occurred_at: string;
}

function transactionsUrl() {
  return `${API_BASE_URL}/api/v1/transactions`;
}

function claimTransactionsUrl(claimNumber: string) {
  return `${API_BASE_URL}/api/v1/claims/${encodeURIComponent(claimNumber)}/transactions`;
}

export async function listTransactions(
  token: string,
  {
    claimNumber,
    transactionType,
    status,
    fromDate,
    toDate,
    limit = 50,
    offset = 0,
    signal,
  }: {
    claimNumber?: string;
    transactionType?: TransactionType;
    status?: TransactionStatus;
    fromDate?: string;
    toDate?: string;
    limit?: number;
    offset?: number;
    signal?: AbortSignal;
  } = {},
): Promise<TransactionListResponse> {
  const url = new URL(transactionsUrl());
  if (claimNumber) url.searchParams.set("claim_number", claimNumber);
  if (transactionType) url.searchParams.set("type", transactionType);
  if (status) url.searchParams.set("status", status);
  if (fromDate) url.searchParams.set("from_date", fromDate);
  if (toDate) url.searchParams.set("to_date", toDate);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  const response = await authedFetch(url.toString(), token, { signal });
  return (await response.json()) as TransactionListResponse;
}

export async function listClaimTransactions(
  token: string,
  claimNumber: string,
  {
    transactionType,
    status,
    limit = 50,
    offset = 0,
    signal,
  }: {
    transactionType?: TransactionType;
    status?: TransactionStatus;
    limit?: number;
    offset?: number;
    signal?: AbortSignal;
  } = {},
): Promise<ClaimTransactionListResponse> {
  const url = new URL(claimTransactionsUrl(claimNumber));
  if (transactionType) url.searchParams.set("type", transactionType);
  if (status) url.searchParams.set("status", status);
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  const response = await authedFetch(url.toString(), token, { signal });
  return (await response.json()) as ClaimTransactionListResponse;
}

/** Posts one transaction to a claim. View-only: initiates no payment. */
export async function createTransaction(
  token: string,
  body: TransactionCreate,
): Promise<TransactionOut> {
  const response = await authedFetch(transactionsUrl(), token, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return (await response.json()) as TransactionOut;
}

// --- AI copilot chat ---------------------------------------------------------
// Mirrors the chat models in backend/app/schemas.py.

export type ChatCitationKind =
  | "document"
  | "policy_clause"
  | "claim_event"
  | "claim_status"
  | "automated_check"
  | "reviewer_decision";

export interface ChatCitation {
  source_id: string;
  kind: ChatCitationKind;
  label: string;
  excerpt?: string | null;
  document_id: string | null;
  page: number | null;
  locator: string | null;
  rule_id: string | null;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: ChatCitation[];
  suggestions: string[];
  created_at: string;
}

export interface ChatHistoryResponse {
  conversation_id: string | null;
  messages: ChatMessage[];
  total: number;
  has_more: boolean;
}

export type ChatStreamEvent =
  | { type: "citations"; citations: ChatCitation[] }
  | { type: "delta"; text: string }
  | { type: "suggestion"; text: string }
  | {
      type: "complete";
      conversation_id: string;
      message_id: string;
      created_at: string;
    };

function chatUrl(claimNumber: string) {
  return `${claimUrl(claimNumber)}/chat`;
}

export async function listClaimChatHistory(
  token: string,
  claimNumber: string,
  { limit = 50, offset = 0, signal }: { limit?: number; offset?: number; signal?: AbortSignal } = {},
): Promise<ChatHistoryResponse> {
  const url = new URL(chatUrl(claimNumber));
  url.searchParams.set("limit", String(limit));
  url.searchParams.set("offset", String(offset));
  const response = await authedFetch(url.toString(), token, { signal });
  return (await response.json()) as ChatHistoryResponse;
}

export async function deleteClaimChatHistory(token: string, claimNumber: string): Promise<void> {
  await authedFetch(chatUrl(claimNumber), token, { method: "DELETE" });
}

export async function streamClaimChatQuestion(
  token: string,
  claimNumber: string,
  message: string,
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await authedFetch(chatUrl(claimNumber), token, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify({ message }),
    signal,
  });
  if (!response.body) throw new ApiError("The chat response didn't include a stream.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const dispatch = (block: string) => {
    let eventName = "";
    const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith("event:")) eventName = line.slice(6).trim();
      if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
    }
    if (!eventName || data.length === 0) return;

    let parsed: unknown;
    try {
      parsed = JSON.parse(data.join("\n"));
    } catch {
      throw new ApiError("The chat response couldn't be read. Try again.");
    }

    if (eventName === "citations" && Array.isArray(parsed)) {
      onEvent({ type: "citations", citations: parsed as ChatCitation[] });
    } else if (
      (eventName === "delta" || eventName === "suggestion") &&
      parsed !== null &&
      typeof parsed === "object" &&
      "text" in parsed &&
      typeof parsed.text === "string"
    ) {
      onEvent({ type: eventName, text: parsed.text });
    } else if (
      eventName === "complete" &&
      parsed !== null &&
      typeof parsed === "object" &&
      "conversation_id" in parsed &&
      typeof parsed.conversation_id === "string" &&
      "message_id" in parsed &&
      typeof parsed.message_id === "string" &&
      "created_at" in parsed &&
      typeof parsed.created_at === "string"
    ) {
      onEvent({
        type: "complete",
        conversation_id: parsed.conversation_id,
        message_id: parsed.message_id,
        created_at: parsed.created_at,
      });
    } else {
      throw new ApiError("The chat response couldn't be read. Try again.");
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? "";
      for (const block of blocks) dispatch(block);
      if (done) break;
    }
    if (buffer.trim()) dispatch(buffer);
  } finally {
    reader.releaseLock();
  }
}
