// Presentation helpers for claims. Wording follows design.md "Writing".

import type { ClaimStatus } from "@/lib/api";

export const STATUS_ORDER: ClaimStatus[] = [
  "received",
  "in_review",
  "needs_info",
  "approved",
  "denied",
];

interface StatusMeta {
  label: string;
  /** Tailwind classes for the badge: text color and a tinted ring/background. */
  badge: string;
  /** What the reviewer should do next. Shown in the queue and under the sheet. */
  nextAction: string;
}

export const STATUS: Record<ClaimStatus, StatusMeta> = {
  received: {
    label: "Received",
    badge: "text-status-received bg-status-received/8 ring-status-received/25",
    nextAction: "Assign a reviewer",
  },
  in_review: {
    label: "In review",
    badge: "text-status-review bg-status-review/8 ring-status-review/25",
    nextAction: "Approve, deny, or request records",
  },
  needs_info: {
    label: "Needs info",
    badge: "text-status-info bg-status-info/8 ring-status-info/30",
    nextAction: "Wait for records from the provider",
  },
  approved: {
    label: "Approved",
    badge: "text-status-approved bg-status-approved/8 ring-status-approved/25",
    nextAction: "No action needed",
  },
  denied: {
    // The API value is "denied"; the UI uses the reviewer action's wording.
    label: "Rejected",
    badge: "text-status-denied bg-status-denied/8 ring-status-denied/25",
    nextAction: "No action needed",
  },
};

/** Stage track: Received → In review → Decided. Returns the current stage index. */
export function stageIndex(status: ClaimStatus): 0 | 1 | 2 {
  if (status === "received") return 0;
  if (status === "in_review" || status === "needs_info") return 1;
  return 2;
}

// Public-domain ICD-10-CM descriptions for the codes in the demo data. CPT
// descriptions are licensed by the AMA, so procedure codes are shown bare.
const ICD10_DESCRIPTIONS: Record<string, string> = {
  "J06.9": "Acute upper respiratory infection, unspecified",
  "M54.50": "Low back pain, unspecified",
  "S83.511A": "Sprain of anterior cruciate ligament of right knee, initial encounter",
  "K35.80": "Unspecified acute appendicitis",
  "L57.0": "Actinic keratosis",
  "I48.91": "Unspecified atrial fibrillation",
  "S61.411A": "Laceration without foreign body of right hand, initial encounter",
  "M23.221":
    "Derangement of posterior horn of medial meniscus due to old tear or injury, right knee",
};

export function describeDiagnosis(code: string): string | undefined {
  return ICD10_DESCRIPTIONS[code];
}

export function formatMoney(amount: string, currency: string): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(
    Number(amount),
  );
}

export function formatDate(iso: string): string {
  // Parse as a calendar date so the day never shifts with the viewer's timezone.
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** "Nov 24" style short date for dense lists, from an ISO datetime. */
export function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

/** "340 KB" / "4.2 MB" for file lists. */
export function formatFileSize(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
