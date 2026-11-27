// Document checklists per claim type. Each checklist lists the required
// document kinds and what each one is for. Used by missing-document detection:
// a required kind not on file produces a missing_document flag.

import type { ClaimType } from "./claim-types";
import type { DocumentKind } from "./types";

export interface ChecklistItem {
  /** Document kind, e.g. "bill" or "clinical_note". */
  kind: DocumentKind;
  /** Display label, e.g. "Itemized bill" or "Visit note". */
  label: string;
  /** Plain-language explanation of what the document would confirm. */
  purpose: string;
  required: boolean;
}

export interface Checklist {
  claimType: ClaimType;
  required: ChecklistItem[];
  optional: ChecklistItem[];
}

export const CHECKLISTS: Record<ClaimType, Checklist> = {
  office_visit: {
    claimType: "office_visit",
    required: [
      {
        kind: "bill",
        label: "Itemized bill",
        purpose: "Shows the services billed and the total charged.",
        required: true,
      },
      {
        kind: "clinical_note",
        label: "Visit note",
        purpose: "Confirms the visit happened and documents the diagnosis and treatment.",
        required: true,
      },
    ],
    optional: [],
  },
  imaging: {
    claimType: "imaging",
    required: [
      {
        kind: "bill",
        label: "Itemized bill",
        purpose: "Shows the services billed and the total charged.",
        required: true,
      },
      {
        kind: "referral",
        label: "Referral",
        purpose: "Confirms the imaging was ordered by the treating provider.",
        required: true,
      },
      {
        kind: "clinical_note",
        label: "Visit note",
        purpose: "Documents the symptoms and exam that led to the imaging order.",
        required: true,
      },
    ],
    optional: [],
  },
  physical_therapy: {
    claimType: "physical_therapy",
    required: [
      {
        kind: "bill",
        label: "Itemized bill",
        purpose: "Shows the services billed and the total charged.",
        required: true,
      },
      {
        kind: "prescription",
        label: "Prescription",
        purpose: "Confirms the therapy was ordered by the treating provider.",
        required: true,
      },
      {
        kind: "clinical_note",
        label: "Visit note",
        purpose: "Documents the evaluation and plan of care.",
        required: true,
      },
    ],
    optional: [],
  },
  surgery: {
    claimType: "surgery",
    required: [
      {
        kind: "bill",
        label: "Itemized bill",
        purpose: "Shows the services billed and the total charged.",
        required: true,
      },
      {
        kind: "discharge_summary",
        label: "Discharge summary",
        purpose: "Documents the procedure and the patient's condition on discharge.",
        required: true,
      },
      {
        kind: "clinical_note",
        label: "Operative note",
        purpose: "Documents the procedure performed and intraoperative findings.",
        required: true,
      },
      {
        kind: "prescription",
        label: "Prescription",
        purpose: "Confirms any post-operative medication was ordered.",
        required: true,
      },
    ],
    optional: [],
  },
  urgent_care: {
    claimType: "urgent_care",
    required: [
      {
        kind: "bill",
        label: "Itemized bill",
        purpose: "Shows the services billed and the total charged.",
        required: true,
      },
    ],
    optional: [],
  },
  dermatology: {
    claimType: "dermatology",
    required: [
      {
        kind: "bill",
        label: "Itemized bill",
        purpose: "Shows the services billed and the total charged.",
        required: true,
      },
      {
        kind: "clinical_note",
        label: "Visit note",
        purpose: "Documents the skin condition examined and the procedure performed.",
        required: true,
      },
    ],
    optional: [],
  },
  cardiology: {
    claimType: "cardiology",
    required: [
      {
        kind: "bill",
        label: "Itemized bill",
        purpose: "Shows the services billed and the total charged.",
        required: true,
      },
      {
        kind: "clinical_note",
        label: "Visit note",
        purpose: "Documents the symptoms and exam that led to the test.",
        required: true,
      },
      {
        kind: "prescription",
        label: "Prescription",
        purpose: "Confirms any medication was ordered.",
        required: true,
      },
    ],
    optional: [],
  },
};

export function checklistFor(claimType: ClaimType): Checklist {
  return CHECKLISTS[claimType];
}

/** Display label for a document kind. */
export function documentKindLabel(kind: DocumentKind): string {
  const LABELS: Record<DocumentKind, string> = {
    bill: "Bill",
    discharge_summary: "Discharge summary",
    prescription: "Prescription",
    policy: "Policy",
    clinical_note: "Clinical note",
    referral: "Referral",
  };
  return LABELS[kind];
}
