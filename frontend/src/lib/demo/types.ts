// Types for the synthetic claim-detail records that enrich the API's claim list.
// The API (GET /api/v1/claims/demo) has no endpoints for documents, extraction,
// policy checks, or decisions yet, so these records live in the frontend and are
// labelled as demo data wherever they appear.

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

/** Exact citation into the (fictional) plan document. */
export interface ClauseCitation {
  documentId: string;
  section: string;
  page: number;
  quote: string;
}

/** An automated policy check. Never a coverage decision. */
export interface PolicyCheck {
  id: string;
  title: string;
  result: "pass" | "fail" | "needs_review";
  explanation: string;
  clause: ClauseCitation;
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
  /** "seed": part of the synthetic record. "local": made in this browser. */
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
  checks: PolicyCheck[];
  flags: ClaimFlag[];
  timeline: TimelineEvent[];
  decisions: ReviewerDecision[];
  patient: PatientStatus;
}

/** A claim from the API joined with its synthetic detail and any local decisions. */
export interface WorkspaceClaim extends ClaimSummary {
  /** Status after applying the latest local reviewer decision, if any. */
  effectiveStatus: ClaimStatus;
  detail: ClaimDetail | null;
  /** Seed and local decisions, newest first. */
  decisions: ReviewerDecision[];
  updatedAt: string | null;
  pendingAction: string;
}
