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
  // FastAPI errors carry a human-readable `detail`; prefer it when present.
  let detail: string | undefined;
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object" && "detail" in body && typeof body.detail === "string") {
      detail = body.detail;
    }
  } catch {
    // Not JSON; fall through to the status-based message.
  }
  if (response.status === 401) {
    return detail ?? "The API didn't accept your sign-in. Sign out and back in, then try again.";
  }
  return detail ?? `The API responded with ${response.status} ${response.statusText}.`;
}
