// Types for the synthetic claim-detail records that enrich the API's claim list.
// Policy checks come from the API (GET /api/v1/claims/{cn}/coverage-checks); the rest
// of these records live in the frontend and are labelled as demo data where they appear.

import type { ClaimStatus, ClaimSummary } from "@/lib/api";

export type DocumentKind =
  | "bill"
  | "discharge_summary"
  | "prescription"
  | "policy"
  | "clinical_note"
  | "referral";

export interface ClaimDocument {
  id: string;
  kind: DocumentKind;
  title: string;
  pages: number;
  /** ISO datetime the document was received. */
  receivedAt: string;
  from: string;
}

/** Where a piece of extracted evidence came from. */
export interface SourceRef {
  documentId: string;
  page: number;
  /** Human-readable position on the page, e.g. "line 3" or "header". */
  locator: string;
}

/** A value read out of a submitted document by automated extraction. */
export interface ExtractedField {
  label: string;
  value: string;
  source: SourceRef;
  /** 0–1 extraction confidence. */
  confidence: number;
}

export interface ClaimFlag {
  id: string;
  kind: "missing_document" | "billing_anomaly";
  title: string;
  detail: string;
  source?: SourceRef;
  /** Set when a reviewer has looked at the flag and closed it. */
  resolution?: string;
}

/** A reviewer's resolution of a flag, stored in browser localStorage. */
export interface FlagResolution {
  id: string; // the flag id it resolves
  claimNumber: string;
  action: "resolved" | "request_info";
  note: string; // required
  reviewer: string;
  at: string;
  origin: "local";
}

export type ActorType = "system" | "automation" | "reviewer" | "provider" | "member";

export interface TimelineEvent {
  at: string;
  actor: { type: ActorType; name: string };
  text: string;
}

export type DecisionAction = "approve" | "request_info" | "reject";

export interface ReviewerDecision {
  id: string;
  claimNumber: string;
  action: DecisionAction;
  rationale: string;
  reviewer: string;
  at: string;
  /** "seed": part of the synthetic record. "local": submitted by a reviewer. */
  origin: "seed" | "local";
}

export interface PatientStatus {
  covered: string;
  missing: string[];
  nextActor: string;
  nextStep: string;
  delay?: string;
}

export interface ClaimDetail {
  owner: { name: string; role: string } | null;
  updatedAt: string;
  pendingAction: string;
  documents: ClaimDocument[];
  extracted: ExtractedField[];
  flags: ClaimFlag[];
  timeline: TimelineEvent[];
  decisions: ReviewerDecision[];
  patient: PatientStatus;
}

/** A claim from the API joined with its synthetic detail and reviewer decisions. */
export interface WorkspaceClaim extends ClaimSummary {
  /** Status after applying the latest reviewer decision, if any. */
  effectiveStatus: ClaimStatus;
  detail: ClaimDetail | null;
  /** Seed and reviewer decisions, newest first. */
  decisions: ReviewerDecision[];
  updatedAt: string | null;
  pendingAction: string;
}
