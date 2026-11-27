import type { ClaimStatus } from "@/lib/api";

import type { ActorType, DecisionAction, DocumentKind, PolicyCheck } from "./types";

export const DOCUMENT_KIND_LABEL: Record<DocumentKind, string> = {
  bill: "Bill",
  discharge_summary: "Discharge summary",
  prescription: "Prescription",
  policy: "Policy",
  clinical_note: "Clinical note",
  referral: "Referral",
};

/** Action names stay identical from button to audit entry (design.md "Writing"). */
export const DECISION: Record<
  DecisionAction,
  { button: string; past: string; result: ClaimStatus; help: string }
> = {
  approve: {
    button: "Approve",
    past: "Approved",
    result: "approved",
    help: "The claim meets the plan's terms and can be paid.",
  },
  request_info: {
    button: "Request information",
    past: "Requested information",
    result: "needs_info",
    help: "Something is missing. The claim waits until it arrives.",
  },
  reject: {
    button: "Reject",
    past: "Rejected",
    result: "denied",
    help: "The plan doesn't cover this claim. The member can appeal.",
  },
};

export const CHECK_RESULT: Record<
  PolicyCheck["result"],
  { label: string; className: string }
> = {
  pass: { label: "Check passed", className: "text-status-approved" },
  fail: { label: "Check failed", className: "text-status-denied" },
  needs_review: { label: "Needs a reviewer", className: "text-status-info" },
};

export const ACTOR_LABEL: Record<ActorType, string> = {
  system: "System",
  automation: "Automated",
  reviewer: "Reviewer",
  provider: "Provider",
  member: "Member",
};

export function confidenceBand(confidence: number): {
  label: "High" | "Medium" | "Low";
  className: string;
  hint?: string;
} {
  if (confidence >= 0.9) return { label: "High", className: "bg-status-approved" };
  if (confidence >= 0.75) return { label: "Medium", className: "bg-status-info" };
  return { label: "Low", className: "bg-status-denied", hint: "Check against the source" };
}
