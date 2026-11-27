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
