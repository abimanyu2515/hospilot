// Synthetic claim-detail records, keyed by the API's claim numbers.
//
// Everything here is fictional: providers, reviewers, the "ClearClaim Demo Health
// Plan" and its clauses. Diagnosis descriptions are public ICD-10-CM text; CPT
// codes are shown as bare codes (descriptors are licensed by the AMA).

import type { ClaimDetail, ClaimDocument } from "./types";

export const DEMO_PLAN = {
  name: "ClearClaim Demo Health Plan",
  number: "CC-DEMO-2026",
} as const;

/** Every claim carries the member's plan document, which policy checks cite. */
function planDocument(receivedAt: string): ClaimDocument {
  return {
    id: "plan",
    kind: "policy",
    title: `${DEMO_PLAN.name}, policy ${DEMO_PLAN.number}`,
    pages: 48,
    receivedAt,
    from: "Plan document library",
  };
}

const CLAUSES = {
  timelyFiling: {
    documentId: "plan",
    section: "2.5",
    page: 6,
    quote: "Claims must be submitted within 90 days of the date of service.",
  },
  officeVisits: {
    documentId: "plan",
    section: "3.1(a)",
    page: 9,
    quote:
      "Office visits with an in-network primary care provider for the diagnosis or treatment of illness are covered.",
  },
  urgentCare: {
    documentId: "plan",
    section: "3.2",
    page: 10,
    quote: "Services at an in-network urgent care center are covered without a referral.",
  },
  physicalTherapy: {
    documentId: "plan",
    section: "3.4(b)",
    page: 11,
    quote:
      "Outpatient physical therapy is covered for up to 20 visits per calendar year when prescribed by a treating provider.",
  },
  imagingNecessity: {
    documentId: "plan",
    section: "4.1",
    page: 13,
    quote:
      "Advanced imaging of the spine is covered when symptoms persist after at least six weeks of conservative treatment.",
  },
  imagingPriorAuth: {
    documentId: "plan",
    section: "4.2(b)",
    page: 14,
    quote: "MRI and CT studies require prior authorization before the date of service.",
  },
  echoFrequency: {
    documentId: "plan",
    section: "4.3(c)",
    page: 15,
    quote:
      "Transthoracic echocardiography is covered once per 12 months unless a change in clinical status is documented.",
  },
  outpatientSurgeryAuth: {
    documentId: "plan",
    section: "5.3(a)",
    page: 19,
    quote:
      "Outpatient surgical procedures require prior authorization valid on the date of service.",
  },
  emergencyAdmission: {
    documentId: "plan",
    section: "6.1",
    page: 22,
    quote: "Emergency admissions do not require prior authorization.",
  },
  inpatientStay: {
    documentId: "plan",
    section: "6.3",
    page: 23,
    quote:
      "Inpatient days are covered when the discharge summary documents medical necessity for each day of the stay.",
  },
  outOfNetwork: {
    documentId: "plan",
    section: "9.2(a)",
    page: 31,
    quote: "Services from out-of-network providers are not covered, except for emergency care.",
  },
} as const;

export const DEMO_RECORDS: Record<string, ClaimDetail> = {
  "DEMO-0001": {
    owner: null,
    updatedAt: "2026-11-24T09:12:00Z",
    pendingAction: "Assign a reviewer",
    documents: [
      {
        id: "bill",
        kind: "bill",
        title: "Itemized bill",
        pages: 1,
        receivedAt: "2026-11-20T14:05:00Z",
        from: "Example Family Clinic",
      },
      {
        id: "note",
        kind: "clinical_note",
        title: "Visit summary",
        pages: 2,
        receivedAt: "2026-11-20T14:05:00Z",
        from: "Example Family Clinic",
      },
      planDocument("2026-11-20T14:05:00Z"),
    ],
    extracted: [
      { label: "Date of service", value: "Sep 14, 2026", source: { documentId: "bill", page: 1, locator: "line 1" }, confidence: 0.99 },
      { label: "Procedure code", value: "99213", source: { documentId: "bill", page: 1, locator: "line 1" }, confidence: 0.98 },
      { label: "Diagnosis code", value: "J06.9", source: { documentId: "note", page: 1, locator: "assessment" }, confidence: 0.94 },
      { label: "Billed amount", value: "$145.00", source: { documentId: "bill", page: 1, locator: "total" }, confidence: 0.99 },
      { label: "Rendering provider", value: "Example Family Clinic", source: { documentId: "bill", page: 1, locator: "header" }, confidence: 0.97 },
    ],
    checks: [
      {
        id: "c1",
        title: "Office visit is a covered benefit",
        result: "pass",
        explanation: "In-network primary care visit for an acute illness.",
        clause: CLAUSES.officeVisits,
      },
      {
        id: "c2",
        title: "Submitted on time",
        result: "pass",
        explanation: "Submitted 67 days after the date of service.",
        clause: CLAUSES.timelyFiling,
      },
    ],
    flags: [],
    timeline: [
      { at: "2026-11-20T14:05:00Z", actor: { type: "provider", name: "Example Family Clinic" }, text: "Submitted the claim with 2 documents." },
      { at: "2026-11-20T14:06:00Z", actor: { type: "automation", name: "Document extraction" }, text: "Read 5 fields from the bill and visit summary." },
      { at: "2026-11-24T09:12:00Z", actor: { type: "automation", name: "Policy checks" }, text: "Ran 2 checks. Both passed." },
    ],
    decisions: [],
    patient: {
      covered: "Your office visit for a respiratory infection is a covered benefit.",
      missing: [],
      nextActor: "ClearClaim",
      nextStep: "A reviewer will be assigned to your claim.",
      delay: "Your claim is waiting in the review queue. Nothing is needed from you.",
    },
  },

  "DEMO-0002": {
    owner: { name: "Priya Nair", role: "Claims reviewer" },
    updatedAt: "2026-11-25T16:40:00Z",
    pendingAction: "Confirm prior authorization",
    documents: [
      { id: "bill", kind: "bill", title: "Itemized bill", pages: 1, receivedAt: "2026-11-12T10:20:00Z", from: "Sample Imaging Center" },
      { id: "referral", kind: "referral", title: "Imaging referral", pages: 1, receivedAt: "2026-11-12T10:20:00Z", from: "Example Family Clinic" },
      { id: "report", kind: "clinical_note", title: "Radiology report, lumbar MRI", pages: 2, receivedAt: "2026-11-12T10:21:00Z", from: "Sample Imaging Center" },
      planDocument("2026-11-12T10:20:00Z"),
    ],
    extracted: [
      { label: "Date of service", value: "Sep 22, 2026", source: { documentId: "bill", page: 1, locator: "line 1" }, confidence: 0.99 },
      { label: "Procedure code", value: "72148", source: { documentId: "bill", page: 1, locator: "line 1" }, confidence: 0.97 },
      { label: "Diagnosis code", value: "M54.50", source: { documentId: "referral", page: 1, locator: "reason for referral" }, confidence: 0.93 },
      { label: "Conservative treatment before imaging", value: "3 weeks of physical therapy", source: { documentId: "referral", page: 1, locator: "history" }, confidence: 0.72 },
      { label: "Prior authorization number", value: "Not found", source: { documentId: "bill", page: 1, locator: "authorization box" }, confidence: 0.88 },
      { label: "Billed amount", value: "$1,280.00", source: { documentId: "bill", page: 1, locator: "total" }, confidence: 0.99 },
    ],
    checks: [
      {
        id: "c1",
        title: "Prior authorization for MRI",
        result: "needs_review",
        explanation: "No authorization number was found on the bill or referral.",
        clause: CLAUSES.imagingPriorAuth,
      },
      {
        id: "c2",
        title: "Six weeks of conservative treatment",
        result: "needs_review",
        explanation: "The referral mentions 3 weeks of physical therapy. Extraction confidence is medium.",
        clause: CLAUSES.imagingNecessity,
      },
      {
        id: "c3",
        title: "Submitted on time",
        result: "pass",
        explanation: "Submitted 51 days after the date of service.",
        clause: CLAUSES.timelyFiling,
      },
    ],
    flags: [
      {
        id: "f1",
        kind: "missing_document",
        title: "Prior authorization record",
        detail: "MRI requires authorization before the date of service. None was submitted.",
      },
      {
        id: "f2",
        kind: "billing_anomaly",
        title: "Charge above the demo plan's usual range",
        detail: "$1,280.00 billed for 72148. Synthetic reference range for this plan: $450 to $900.",
        source: { documentId: "bill", page: 1, locator: "line 1" },
      },
    ],
    timeline: [
      { at: "2026-11-12T10:20:00Z", actor: { type: "provider", name: "Sample Imaging Center" }, text: "Submitted the claim with 3 documents." },
      { at: "2026-11-12T10:22:00Z", actor: { type: "automation", name: "Document extraction" }, text: "Read 6 fields. 1 has medium confidence." },
      { at: "2026-11-12T10:23:00Z", actor: { type: "automation", name: "Policy checks" }, text: "Ran 3 checks. 2 need review." },
      { at: "2026-11-25T16:40:00Z", actor: { type: "reviewer", name: "Priya Nair" }, text: "Took ownership of the claim." },
    ],
    decisions: [],
    patient: {
      covered: "A lumbar MRI can be covered when it is approved before the scan.",
      missing: ["The pre-approval number for your MRI, from Sample Imaging Center"],
      nextActor: "ClearClaim reviewer",
      nextStep: "Priya Nair is checking whether the scan was approved in advance.",
      delay: "Your plan needs pre-approval for this kind of MRI, and we haven't found it yet.",
    },
  },

  "DEMO-0003": {
    owner: { name: "Marcus Osei", role: "Claims reviewer" },
    updatedAt: "2026-11-18T11:05:00Z",
    pendingAction: "Waiting on therapy progress notes",
    documents: [
      { id: "bill", kind: "bill", title: "Itemized bill", pages: 1, receivedAt: "2026-11-10T08:45:00Z", from: "Placeholder Physical Therapy" },
      { id: "rx", kind: "prescription", title: "Physical therapy prescription", pages: 1, receivedAt: "2026-11-10T08:45:00Z", from: "Example Family Clinic" },
      planDocument("2026-11-10T08:45:00Z"),
    ],
    extracted: [
      { label: "Date of service", value: "Oct 3, 2026", source: { documentId: "bill", page: 1, locator: "line 1" }, confidence: 0.99 },
      { label: "Procedure code", value: "97110", source: { documentId: "bill", page: 1, locator: "line 1" }, confidence: 0.96 },
      { label: "Diagnosis code", value: "S83.511A", source: { documentId: "rx", page: 1, locator: "diagnosis" }, confidence: 0.91 },
      { label: "Visits prescribed", value: "12", source: { documentId: "rx", page: 1, locator: "plan" }, confidence: 0.86 },
      { label: "Visits used this year", value: "Unknown", source: { documentId: "bill", page: 1, locator: "visit count" }, confidence: 0.4 },
    ],
    checks: [
      {
        id: "c1",
        title: "Within the yearly visit limit",
        result: "needs_review",
        explanation: "The bill doesn't show how many visits were used in 2026.",
        clause: CLAUSES.physicalTherapy,
      },
      {
        id: "c2",
        title: "Submitted on time",
        result: "pass",
        explanation: "Submitted 38 days after the date of service.",
        clause: CLAUSES.timelyFiling,
      },
    ],
    flags: [
      {
        id: "f1",
        kind: "missing_document",
        title: "Therapy progress notes",
        detail: "Needed to confirm the visit count against the 20-visit yearly limit.",
      },
    ],
    timeline: [
      { at: "2026-11-10T08:45:00Z", actor: { type: "provider", name: "Placeholder Physical Therapy" }, text: "Submitted the claim with 2 documents." },
      { at: "2026-11-10T08:47:00Z", actor: { type: "automation", name: "Document extraction" }, text: "Read 5 fields. 1 has low confidence." },
      { at: "2026-11-10T08:48:00Z", actor: { type: "automation", name: "Policy checks" }, text: "Ran 2 checks. 1 needs review." },
      { at: "2026-11-18T11:05:00Z", actor: { type: "reviewer", name: "Marcus Osei" }, text: "Requested progress notes from the provider." },
    ],
    decisions: [
      {
        id: "seed-0003-1",
        claimNumber: "DEMO-0003",
        action: "request_info",
        rationale:
          "The 2026 visit count isn't in the records. Need the plan of care and progress notes to check the 20-visit limit.",
        reviewer: "Marcus Osei",
        at: "2026-11-18T11:05:00Z",
        origin: "seed",
      },
    ],
    patient: {
      covered: "Physical therapy is covered for up to 20 visits a year.",
      missing: ["Therapy progress notes, from Placeholder Physical Therapy"],
      nextActor: "Placeholder Physical Therapy",
      nextStep: "We asked your therapist's office for your progress notes on Nov 18.",
      delay: "We can't confirm how many visits you've used this year until the notes arrive.",
    },
  },

  "DEMO-0004": {
    owner: { name: "Priya Nair", role: "Claims reviewer" },
    updatedAt: "2026-11-10T15:30:00Z",
    pendingAction: "No action needed",
    documents: [
      { id: "bill", kind: "bill", title: "Itemized hospital bill", pages: 4, receivedAt: "2026-09-15T12:00:00Z", from: "Example General Hospital" },
      { id: "discharge", kind: "discharge_summary", title: "Discharge summary", pages: 3, receivedAt: "2026-09-15T12:00:00Z", from: "Example General Hospital" },
      { id: "op", kind: "clinical_note", title: "Operative report", pages: 2, receivedAt: "2026-09-15T12:01:00Z", from: "Example General Hospital" },
      planDocument("2026-09-15T12:00:00Z"),
    ],
    extracted: [
      { label: "Admission type", value: "Emergency", source: { documentId: "discharge", page: 1, locator: "admission details" }, confidence: 0.98 },
      { label: "Admitted / discharged", value: "Aug 30 to Sep 1, 2026", source: { documentId: "discharge", page: 1, locator: "dates" }, confidence: 0.97 },
      { label: "Procedure code", value: "44970", source: { documentId: "bill", page: 2, locator: "line 14" }, confidence: 0.96 },
      { label: "Diagnosis code", value: "K35.80", source: { documentId: "discharge", page: 1, locator: "principal diagnosis" }, confidence: 0.95 },
      { label: "Venipuncture lines", value: "2 on Aug 30", source: { documentId: "bill", page: 3, locator: "lines 22–23" }, confidence: 0.9 },
      { label: "Billed amount", value: "$18,420.00", source: { documentId: "bill", page: 4, locator: "total" }, confidence: 0.99 },
    ],
    checks: [
      {
        id: "c1",
        title: "Emergency admission without prior authorization",
        result: "pass",
        explanation: "The discharge summary records an emergency admission through the ER.",
        clause: CLAUSES.emergencyAdmission,
      },
      {
        id: "c2",
        title: "Each inpatient day documented",
        result: "pass",
        explanation: "Two inpatient days, each with a progress entry in the discharge summary.",
        clause: CLAUSES.inpatientStay,
      },
      {
        id: "c3",
        title: "Submitted on time",
        result: "pass",
        explanation: "Submitted 16 days after the date of service.",
        clause: CLAUSES.timelyFiling,
      },
    ],
    flags: [
      {
        id: "f1",
        kind: "billing_anomaly",
        title: "Possible duplicate line",
        detail: "Venipuncture is billed twice on Aug 30.",
        source: { documentId: "bill", page: 3, locator: "lines 22–23" },
        resolution: "Reviewer confirmed two separate blood draws in the discharge summary.",
      },
    ],
    timeline: [
      { at: "2026-09-15T12:00:00Z", actor: { type: "provider", name: "Example General Hospital" }, text: "Submitted the claim with 3 documents." },
      { at: "2026-09-15T12:03:00Z", actor: { type: "automation", name: "Document extraction" }, text: "Read 6 fields." },
      { at: "2026-09-15T12:04:00Z", actor: { type: "automation", name: "Policy checks" }, text: "Ran 3 checks. All passed. Flagged 1 possible duplicate line." },
      { at: "2026-11-10T15:30:00Z", actor: { type: "reviewer", name: "Priya Nair" }, text: "Approved the claim." },
    ],
    decisions: [
      {
        id: "seed-0004-1",
        claimNumber: "DEMO-0004",
        action: "approve",
        rationale:
          "Emergency appendectomy with admission documented in the discharge summary. The two venipuncture lines match two separate draws.",
        reviewer: "Priya Nair",
        at: "2026-11-10T15:30:00Z",
        origin: "seed",
      },
    ],
    patient: {
      covered: "Your emergency surgery and 2-night hospital stay are covered.",
      missing: [],
      nextActor: "ClearClaim",
      nextStep: "Payment to Example General Hospital is being processed.",
    },
  },

  "DEMO-0005": {
    owner: { name: "Marcus Osei", role: "Claims reviewer" },
    updatedAt: "2026-10-02T13:15:00Z",
    pendingAction: "No action needed",
    documents: [
      { id: "bill", kind: "bill", title: "Itemized bill", pages: 1, receivedAt: "2026-09-12T09:30:00Z", from: "Demo Dermatology Group" },
      { id: "note", kind: "clinical_note", title: "Visit note", pages: 1, receivedAt: "2026-09-12T09:30:00Z", from: "Demo Dermatology Group" },
      planDocument("2026-09-12T09:30:00Z"),
    ],
    extracted: [
      { label: "Date of service", value: "Sep 5, 2026", source: { documentId: "bill", page: 1, locator: "line 1" }, confidence: 0.99 },
      { label: "Procedure code", value: "17000", source: { documentId: "bill", page: 1, locator: "line 1" }, confidence: 0.97 },
      { label: "Diagnosis code", value: "L57.0", source: { documentId: "note", page: 1, locator: "assessment" }, confidence: 0.95 },
      { label: "Place of service", value: "Office, scheduled visit", source: { documentId: "note", page: 1, locator: "visit type" }, confidence: 0.92 },
    ],
    checks: [
      {
        id: "c1",
        title: "Provider is in network",
        result: "fail",
        explanation: "Demo Dermatology Group was not in the plan network on Sep 5, 2026, and the visit was not an emergency.",
        clause: CLAUSES.outOfNetwork,
      },
      {
        id: "c2",
        title: "Submitted on time",
        result: "pass",
        explanation: "Submitted 7 days after the date of service.",
        clause: CLAUSES.timelyFiling,
      },
    ],
    flags: [],
    timeline: [
      { at: "2026-09-12T09:30:00Z", actor: { type: "provider", name: "Demo Dermatology Group" }, text: "Submitted the claim with 2 documents." },
      { at: "2026-09-12T09:32:00Z", actor: { type: "automation", name: "Policy checks" }, text: "Ran 2 checks. 1 failed." },
      { at: "2026-10-02T13:15:00Z", actor: { type: "reviewer", name: "Marcus Osei" }, text: "Rejected the claim." },
    ],
    decisions: [
      {
        id: "seed-0005-1",
        claimNumber: "DEMO-0005",
        action: "reject",
        rationale:
          "Provider was out of network on the date of service and the visit was not an emergency (section 9.2(a)). The member can appeal with a network exception request.",
        reviewer: "Marcus Osei",
        at: "2026-10-02T13:15:00Z",
        origin: "seed",
      },
    ],
    patient: {
      covered: "Treating this skin condition is covered, but only by in-network providers.",
      missing: [],
      nextActor: "You",
      nextStep: "You can appeal within 180 days and ask for a network exception.",
    },
  },

  "DEMO-0006": {
    owner: { name: "Dana Whitfield", role: "Clinical reviewer" },
    updatedAt: "2026-11-26T10:05:00Z",
    pendingAction: "Review repeat echocardiogram",
    documents: [
      { id: "bill", kind: "bill", title: "Itemized bill", pages: 1, receivedAt: "2026-11-02T15:10:00Z", from: "Sample Cardiology Associates" },
      { id: "note", kind: "clinical_note", title: "Cardiology visit note", pages: 3, receivedAt: "2026-11-02T15:10:00Z", from: "Sample Cardiology Associates" },
      { id: "rx", kind: "prescription", title: "Anticoagulant prescription", pages: 1, receivedAt: "2026-11-02T15:11:00Z", from: "Sample Cardiology Associates" },
      planDocument("2026-11-02T15:10:00Z"),
    ],
    extracted: [
      { label: "Date of service", value: "Oct 11, 2026", source: { documentId: "bill", page: 1, locator: "line 1" }, confidence: 0.99 },
      { label: "Procedure code", value: "93306", source: { documentId: "bill", page: 1, locator: "line 1" }, confidence: 0.97 },
      { label: "Diagnosis code", value: "I48.91", source: { documentId: "note", page: 2, locator: "assessment" }, confidence: 0.92 },
      { label: "Previous echocardiogram", value: "Jul 2, 2026 (claims history)", source: { documentId: "note", page: 1, locator: "history" }, confidence: 0.81 },
      { label: "Change in clinical status", value: "New irregular heartbeat noted", source: { documentId: "note", page: 2, locator: "findings" }, confidence: 0.68 },
    ],
    checks: [
      {
        id: "c1",
        title: "Echocardiogram frequency",
        result: "needs_review",
        explanation: "A previous echocardiogram was 3 months earlier. A documented change in status may allow it; extraction confidence is low.",
        clause: CLAUSES.echoFrequency,
      },
      {
        id: "c2",
        title: "Submitted on time",
        result: "pass",
        explanation: "Submitted 22 days after the date of service.",
        clause: CLAUSES.timelyFiling,
      },
    ],
    flags: [
      {
        id: "f1",
        kind: "billing_anomaly",
        title: "Repeat service within 12 months",
        detail: "Same procedure billed on Jul 2, 2026 for this member.",
        source: { documentId: "bill", page: 1, locator: "line 1" },
      },
    ],
    timeline: [
      { at: "2026-11-02T15:10:00Z", actor: { type: "provider", name: "Sample Cardiology Associates" }, text: "Submitted the claim with 3 documents." },
      { at: "2026-11-02T15:13:00Z", actor: { type: "automation", name: "Document extraction" }, text: "Read 5 fields. 1 has low confidence." },
      { at: "2026-11-02T15:14:00Z", actor: { type: "automation", name: "Policy checks" }, text: "Ran 2 checks. 1 needs review." },
      { at: "2026-11-26T10:05:00Z", actor: { type: "reviewer", name: "Dana Whitfield" }, text: "Took ownership for clinical review." },
    ],
    decisions: [],
    patient: {
      covered: "A heart ultrasound is covered to diagnose a heart rhythm problem.",
      missing: [],
      nextActor: "ClearClaim clinical reviewer",
      nextStep: "Dana Whitfield is checking why a second scan was needed within a year.",
      delay: "A second scan within 12 months needs a medical review before we can decide.",
    },
  },

  "DEMO-0007": {
    owner: null,
    updatedAt: "2026-11-26T18:20:00Z",
    pendingAction: "Assign a reviewer",
    documents: [
      { id: "bill", kind: "bill", title: "Itemized bill", pages: 1, receivedAt: "2026-11-26T18:15:00Z", from: "Example Urgent Care" },
      planDocument("2026-11-26T18:15:00Z"),
    ],
    extracted: [
      { label: "Date of service", value: "Oct 28, 2026", source: { documentId: "bill", page: 1, locator: "line 1" }, confidence: 0.99 },
      { label: "Procedure code", value: "12002", source: { documentId: "bill", page: 1, locator: "line 2" }, confidence: 0.95 },
      { label: "Diagnosis code", value: "S61.411A", source: { documentId: "bill", page: 1, locator: "diagnosis box" }, confidence: 0.9 },
      { label: "Billed amount", value: "$389.00", source: { documentId: "bill", page: 1, locator: "total" }, confidence: 0.99 },
    ],
    checks: [
      {
        id: "c1",
        title: "Urgent care is a covered benefit",
        result: "pass",
        explanation: "In-network urgent care center; no referral needed.",
        clause: CLAUSES.urgentCare,
      },
      {
        id: "c2",
        title: "Submitted on time",
        result: "pass",
        explanation: "Submitted 29 days after the date of service.",
        clause: CLAUSES.timelyFiling,
      },
    ],
    flags: [
      {
        id: "f1",
        kind: "missing_document",
        title: "Visit note",
        detail: "Needed to confirm the wound length, which determines the repair code billed.",
      },
    ],
    timeline: [
      { at: "2026-11-26T18:15:00Z", actor: { type: "provider", name: "Example Urgent Care" }, text: "Submitted the claim with 1 document." },
      { at: "2026-11-26T18:17:00Z", actor: { type: "automation", name: "Document extraction" }, text: "Read 4 fields." },
      { at: "2026-11-26T18:20:00Z", actor: { type: "automation", name: "Policy checks" }, text: "Ran 2 checks. Both passed. Flagged 1 missing document." },
    ],
    decisions: [],
    patient: {
      covered: "Your urgent care visit to treat a cut on your hand is covered.",
      missing: ["Visit notes, from Example Urgent Care"],
      nextActor: "ClearClaim",
      nextStep: "A reviewer will be assigned and may ask the urgent care for notes.",
      delay: "The visit notes are needed to confirm the size of the repair.",
    },
  },

  "DEMO-0008": {
    owner: { name: "Dana Whitfield", role: "Clinical reviewer" },
    updatedAt: "2026-11-21T14:50:00Z",
    pendingAction: "Waiting on updated authorization",
    documents: [
      { id: "bill", kind: "bill", title: "Itemized bill", pages: 2, receivedAt: "2026-11-04T11:00:00Z", from: "Placeholder Orthopedic Surgery Center" },
      { id: "op", kind: "clinical_note", title: "Operative note", pages: 2, receivedAt: "2026-11-04T11:00:00Z", from: "Placeholder Orthopedic Surgery Center" },
      { id: "discharge", kind: "discharge_summary", title: "Same-day discharge summary", pages: 1, receivedAt: "2026-11-04T11:01:00Z", from: "Placeholder Orthopedic Surgery Center" },
      { id: "rx", kind: "prescription", title: "Post-operative prescription", pages: 1, receivedAt: "2026-11-04T11:01:00Z", from: "Placeholder Orthopedic Surgery Center" },
      planDocument("2026-11-04T11:00:00Z"),
    ],
    extracted: [
      { label: "Date of service", value: "Oct 19, 2026", source: { documentId: "bill", page: 1, locator: "line 1" }, confidence: 0.99 },
      { label: "Procedure code", value: "29881", source: { documentId: "bill", page: 1, locator: "line 1" }, confidence: 0.96 },
      { label: "Diagnosis code", value: "M23.221", source: { documentId: "op", page: 1, locator: "pre-operative diagnosis" }, confidence: 0.93 },
      { label: "Prior authorization", value: "PA-DEMO-4471, valid Sep 1 to Sep 30, 2026", source: { documentId: "bill", page: 1, locator: "authorization box" }, confidence: 0.94 },
      { label: "Implant supply charge", value: "$1,150.00", source: { documentId: "bill", page: 2, locator: "line 9" }, confidence: 0.89 },
    ],
    checks: [
      {
        id: "c1",
        title: "Prior authorization valid on the surgery date",
        result: "fail",
        explanation: "Authorization PA-DEMO-4471 ended on Sep 30, 2026. Surgery was on Oct 19, 2026.",
        clause: CLAUSES.outpatientSurgeryAuth,
      },
      {
        id: "c2",
        title: "Submitted on time",
        result: "pass",
        explanation: "Submitted 16 days after the date of service.",
        clause: CLAUSES.timelyFiling,
      },
    ],
    flags: [
      {
        id: "f1",
        kind: "missing_document",
        title: "Updated prior authorization",
        detail: "The authorization on file expired before the date of surgery.",
      },
      {
        id: "f2",
        kind: "billing_anomaly",
        title: "Supply charge without an invoice",
        detail: "Implant supply billed at $1,150.00 with no manufacturer invoice attached.",
        source: { documentId: "bill", page: 2, locator: "line 9" },
      },
    ],
    timeline: [
      { at: "2026-11-04T11:00:00Z", actor: { type: "provider", name: "Placeholder Orthopedic Surgery Center" }, text: "Submitted the claim with 4 documents." },
      { at: "2026-11-04T11:03:00Z", actor: { type: "automation", name: "Document extraction" }, text: "Read 5 fields." },
      { at: "2026-11-04T11:04:00Z", actor: { type: "automation", name: "Policy checks" }, text: "Ran 2 checks. 1 failed. Flagged 1 billing anomaly." },
      { at: "2026-11-21T14:50:00Z", actor: { type: "reviewer", name: "Dana Whitfield" }, text: "Requested an updated authorization from the provider." },
    ],
    decisions: [
      {
        id: "seed-0008-1",
        claimNumber: "DEMO-0008",
        action: "request_info",
        rationale:
          "Prior authorization PA-DEMO-4471 expired before the surgery date. Need an updated or retroactive authorization, and the implant invoice.",
        reviewer: "Dana Whitfield",
        at: "2026-11-21T14:50:00Z",
        origin: "seed",
      },
    ],
    patient: {
      covered: "Knee surgery is covered when it is approved in advance.",
      missing: [
        "An updated pre-approval, from Placeholder Orthopedic Surgery Center",
        "The invoice for the implant used in your surgery",
      ],
      nextActor: "Placeholder Orthopedic Surgery Center",
      nextStep: "We asked the surgery center for an updated pre-approval on Nov 21.",
      delay: "The pre-approval on file ended before your surgery date.",
    },
  },
};
