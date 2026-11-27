// Maps a procedure code to a claim type. Each claim type drives a document
// checklist used for missing-document detection. Everything here is synthetic
// demo data; no real codes or patients are used.

export type ClaimType =
  | "office_visit"
  | "imaging"
  | "physical_therapy"
  | "surgery"
  | "urgent_care"
  | "dermatology"
  | "cardiology";

/** Procedure codes that map to each claim type (synthetic demo data only). */
export const PROCEDURE_TO_CLAIM_TYPE: Record<string, ClaimType> = {
  // Office visit
  "99213": "office_visit",
  "99214": "office_visit",
  // Imaging
  "72148": "imaging",
  "70553": "imaging",
  // Physical therapy
  "97110": "physical_therapy",
  // Surgery
  "44970": "surgery",
  "29881": "surgery",
  // Urgent care
  "12002": "urgent_care",
  // Dermatology
  "17000": "dermatology",
  // Cardiology
  "93306": "cardiology",
};

/** Human-readable label for a claim type. */
export function claimTypeLabel(claimType: ClaimType): string {
  const LABELS: Record<ClaimType, string> = {
    office_visit: "office visit",
    imaging: "imaging",
    physical_therapy: "physical therapy",
    surgery: "surgery",
    urgent_care: "urgent care",
    dermatology: "dermatology",
    cardiology: "cardiology",
  };
  return LABELS[claimType];
}

/** Derive the claim type from a procedure code. Returns null when unknown. */
export function claimTypeForProcedure(code: string): ClaimType | null {
  return PROCEDURE_TO_CLAIM_TYPE[code] ?? null;
}
