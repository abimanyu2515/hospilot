// Deterministic flag computation: missing documents and billing anomalies.
// No LLM, no backend. Runs on the joined evidence: documents on file,
// extracted fields, and the claim as filed.

import type { ClaimFlag, ClaimDocument, ExtractedField } from "./types";
import type { ClaimSummary } from "@/lib/api";
import { claimTypeForProcedure, claimTypeLabel } from "./claim-types";
import { checklistFor } from "./checklists";

/** Parse a money string like "$1,280.00" into cents as a number, or null. */
function parseMoney(value: string): number | null {
  const n = Number(value.replace(/[$,]/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

/** Format an ISO date as "Sep 14, 2026" without timezone shifts. */
function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function findExtracted(
  fields: ExtractedField[],
  label: string,
  documentId?: string,
): ExtractedField | undefined {
  return fields.find(
    (f) => f.label === label && (documentId === undefined || f.source.documentId === documentId),
  );
}

/**
 * Compute all flags for a claim: missing documents plus billing anomalies.
 * Returns flags sorted with missing documents first, then billing anomalies.
 */
export function computeFlags(inputs: {
  claim: ClaimSummary;
  documents: ClaimDocument[];
  extracted: ExtractedField[];
}): ClaimFlag[] {
  const { claim, documents, extracted } = inputs;
  const flags: ClaimFlag[] = [];
  const bill = documents.find((d) => d.kind === "bill");
  const docKinds = new Set(documents.map((d) => d.kind));

  // --- Missing documents: compare documents on file against the checklist ---
  const claimType = claimTypeForProcedure(claim.procedure_code);
  if (claimType) {
    const checklist = checklistFor(claimType);
    for (const item of checklist.required) {
      if (!docKinds.has(item.kind)) {
        flags.push({
          id: `missing-${claim.claim_number}-${item.kind}`,
          kind: "missing_document",
          title: item.label,
          detail: `${item.purpose} It was not submitted for this ${claimTypeLabel(
            claimType,
          )} claim (procedure ${claim.procedure_code}).`,
          source: bill
            ? { documentId: bill.id, page: bill.pages, locator: "header" }
            : undefined,
        });
      }
    }
  }

  // --- Conflicting dates: bill's date of service vs claim form's service date ---
  const billDos = findExtracted(extracted, "Date of service", bill?.id);
  if (billDos && billDos.value) {
    const claimDate = formatDate(claim.service_date);
    if (billDos.value !== claimDate) {
      flags.push({
        id: `anomaly-dates-${claim.claim_number}`,
        kind: "billing_anomaly",
        title: "Date of service mismatch",
        detail: `Bill says ${billDos.value}, claim form says ${claimDate}.`,
        source: billDos.source,
      });
    }
  }

  // --- Conflicting amounts: bill's total vs claim form's billed amount ---
  const billTotal = findExtracted(extracted, "Billed amount", bill?.id);
  if (billTotal && billTotal.value) {
    const billAmt = parseMoney(billTotal.value);
    const claimAmt = parseMoney(claim.billed_amount);
    if (billAmt !== null && claimAmt !== null && billAmt !== claimAmt) {
      flags.push({
        id: `anomaly-amounts-${claim.claim_number}`,
        kind: "billing_anomaly",
        title: "Amount mismatch",
        detail: `Bill total ${billTotal.value}, claim form ${claim.billed_amount}.`,
        source: billTotal.source,
      });
    }
  }

  // --- Duplicate charges: same procedure code, date, amount on 2+ bill lines ---
  // We identify candidate bill lines from extracted fields on the bill: fields
  // grouped by page and locator. When two or more lines share the same procedure
  // code, date of service and amount, the charge is flagged as a possible duplicate.
  const billFields = extracted.filter((f) => f.source.documentId === bill?.id);
  const lines = extractBillLines(billFields);
  const bySignature = new Map<string, ExtractedField[][]>();
  for (const line of lines) {
    const proc = line.find((f) => /^\d{5}$/.test(f.value));
    const date = line.find((f) => /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/.test(f.value));
    const amount = line.find((f) => /^\$/.test(f.value));
    if (!proc || !date || !amount) continue;
    const sig = `${proc.value}|${date.value}|${amount.value}`;
    if (!bySignature.has(sig)) bySignature.set(sig, []);
    bySignature.get(sig)!.push(line);
  }

  let dupIndex = 0;
  for (const lineGroups of bySignature.values()) {
    if (lineGroups.length < 2) continue;
    const firstLine = lineGroups[0];
    const proc = firstLine.find((f) => /^\d{5}$/.test(f.value))!;
    const date = firstLine.find((f) => /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/.test(f.value))!;
    flags.push({
      id: `anomaly-duplicate-${claim.claim_number}-${dupIndex++}`,
      kind: "billing_anomaly",
      title: "Possible duplicate line",
      detail: `${proc.value} billed twice on ${date.value}.`,
      source: firstLine[0].source,
    });
  }

  return flags;
}

/** Group extracted fields from a bill into candidate lines by page and locator. */
function extractBillLines(fields: ExtractedField[]): ExtractedField[][] {
  const byPage = new Map<string, ExtractedField[]>();
  for (const f of fields) {
    const key = `${f.source.page}|${f.source.locator}`;
    if (!byPage.has(key)) byPage.set(key, []);
    byPage.get(key)!.push(f);
  }
  return Array.from(byPage.values());
}
