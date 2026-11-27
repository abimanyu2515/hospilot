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
