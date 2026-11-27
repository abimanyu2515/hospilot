import type { ReactNode } from "react";

import type { ClaimStatus, ClaimSummary } from "@/lib/api";
import { describeDiagnosis, formatDate, formatMoney, stageIndex } from "@/lib/claims";

const STAGES = ["Received", "In review", "Decided"] as const;

/**
 * The claim as filed, drawn as a ruled form sheet. Box numbers are the real
 * CMS-1500 field numbers for each value (design.md "Concept").
 */
export function ClaimForm({ claim }: { claim: ClaimSummary }) {
  const diagnosis = describeDiagnosis(claim.diagnosis_code);
  return (
    <div className="grid grid-cols-2 border-t border-l border-dropout/45 bg-paper md:grid-cols-6">
      <Box no="24A" label="Date of service" className="md:col-span-2">
        {formatDate(claim.service_date)}
      </Box>
      <Box no="24D" label="Procedure (CPT)" className="md:col-span-2">
        {claim.procedure_code}
      </Box>
      <Box no="1a" label="Insured's ID" className="col-span-2 md:col-span-2">
        {claim.member_reference}
      </Box>
      <Box no="21" label="Diagnosis (ICD-10-CM)" className="col-span-2 md:col-span-6">
        <span>{claim.diagnosis_code}</span>
        {diagnosis && <span className="mt-0.5 block text-sm font-normal text-muted">{diagnosis}</span>}
      </Box>
      <Box no="33" label="Billing provider" className="col-span-2 md:col-span-4">
        {claim.provider_name}
      </Box>
      <Box no="24F" label="Charges" className="col-span-2 md:col-span-2" alignEnd>
        <span className="font-display text-[1.56rem] leading-tight font-semibold">
          {formatMoney(claim.billed_amount, claim.currency)}
        </span>
      </Box>
    </div>
  );
}

function Box({
  no,
  label,
  className = "",
  alignEnd = false,
  children,
}: {
  no: string;
  label: string;
  className?: string;
  alignEnd?: boolean;
  children: ReactNode;
}) {
  return (
    <div className={`min-w-0 border-r border-b border-dropout/45 px-3 pt-1.5 pb-3 ${className}`}>
      <p className="flex items-baseline gap-1.5 text-xs">
        <span className="font-bold text-dropout">{no}</span>
        <span className="text-muted">{label}</span>
      </p>
      <div className={`mt-1.5 text-base font-medium break-words ${alignEnd ? "text-right" : ""}`}>
        {children}
      </div>
    </div>
  );
}

/** Received → In review → Decided. "Needs info" shows as a paused review. */
export function StageTrack({ status }: { status: ClaimStatus }) {
  const current = stageIndex(status);
  const paused = status === "needs_info";
  return (
    <ol aria-label="Review stage" className="grid grid-cols-3 gap-2">
      {STAGES.map((stage, i) => {
        const done = i < current || (i === current && current === 2);
        const active = i === current && current !== 2;
        return (
          <li key={stage} aria-current={active ? "step" : undefined}>
            <div
              className={`h-1.5 rounded-full ${
                done ? "bg-ink" : active ? (paused ? "bg-status-info" : "bg-action") : "bg-ink/10"
              }`}
            />
            <p className={`mt-2 text-sm ${active || done ? "font-semibold" : "text-muted"}`}>
              <span className="text-muted">{i + 1}.</span> {stage}
            </p>
            {active && paused && <p className="text-xs text-status-info">Paused for information</p>}
          </li>
        );
      })}
    </ol>
  );
}
