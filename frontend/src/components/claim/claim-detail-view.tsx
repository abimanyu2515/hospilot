"use client";

import Link from "next/link";
import { useParams } from "next/navigation";

import { formatShortDate } from "@/lib/claims";
import type { WorkspaceClaim } from "@/lib/demo/types";
import { useClaimExtractions } from "@/lib/use-claim-extractions";
import { StatusBadge } from "@/components/status-badge";
import { KindLabel } from "@/components/ui/kind-label";
import { Panel } from "@/components/ui/page-header";
import { EmptyState, WithClaims } from "@/components/ui/states";

import { ClaimForm, StageTrack } from "./claim-form";
import { DocumentsSection } from "./documents-section";
import { EvidenceSection } from "./evidence-section";
import { ExtractionSection } from "./extraction-section";
import { FlagsSection } from "./flags-section";
import { PatientStatusCard } from "./patient-status";
import { PolicyChecks } from "./policy-checks";
import { AuditHistory, ReviewerActions } from "./reviewer-actions";
import { TimelineSection } from "./timeline-section";

export function ClaimDetailView() {
  const params = useParams<{ claimNumber: string }>();
  const claimNumber = decodeURIComponent(params.claimNumber ?? "");
  return (
    <WithClaims loadingLabel="Loading claim">
      {(claims) => {
        const claim = claims.find((c) => c.claim_number === claimNumber);
        return claim ? <ClaimDetail claim={claim} /> : <NotFound claimNumber={claimNumber} />;
      }}
    </WithClaims>
  );
}

function NotFound({ claimNumber }: { claimNumber: string }) {
  return (
    <Panel>
      <EmptyState title={`No claim ${claimNumber}`} action={{ href: "/claims", label: "Back to all claims" }}>
        Check the claim number, or find it from the claims list.
      </EmptyState>
    </Panel>
  );
}

function ClaimDetail({ claim }: { claim: WorkspaceClaim }) {
  const d = claim.detail;
  const localDecisions = claim.decisions.filter((x) => x.origin === "local");
  const extractions = useClaimExtractions(claim.claim_number);
  const extractionStatus =
    extractions.state.kind === "ready"
      ? Object.fromEntries(extractions.state.extractions.map((e) => [e.document_id, e]))
      : {};

  return (
    <div className="space-y-6">
      <div>
        <Link href="/claims" className="text-sm font-semibold text-action hover:underline">
          All claims
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="font-display text-[2.2rem] leading-none font-semibold tracking-tight [font-stretch:90%] sm:text-[2.6rem]">
            {claim.claim_number}
          </h1>
          <StatusBadge status={claim.effectiveStatus} />
        </div>
        <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm">
          <div>
            <dt className="text-muted">Owner</dt>
            <dd className="font-semibold">
              {d?.owner ? `${d.owner.name}, ${d.owner.role}` : "Unassigned"}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Pending action</dt>
            <dd className="font-semibold">{claim.pendingAction}</dd>
          </div>
          <div>
            <dt className="text-muted">Last update</dt>
            <dd className="font-semibold">{claim.updatedAt ? formatShortDate(claim.updatedAt) : "None"}</dd>
          </div>
        </dl>
      </div>

      {/* Key to the three kinds of information used on this page */}
      <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
        <span className="inline-flex items-center gap-1.5">
          <KindLabel kind="evidence" /> read from documents
        </span>
        <span className="inline-flex items-center gap-1.5">
          <KindLabel kind="automated" /> suggestions, never final
        </span>
        <span className="inline-flex items-center gap-1.5">
          <KindLabel kind="decision" /> made by a person
        </span>
      </p>

      <div className="grid items-start gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8">
          <section aria-labelledby="filed-heading">
            <Panel className="space-y-5 p-5">
              <h2 id="filed-heading" className="text-lg font-semibold">
                As filed
              </h2>
              <ClaimForm claim={claim} />
              <StageTrack status={claim.effectiveStatus} />
            </Panel>
          </section>

          {/* Shown for every claim: uploads can arrive before a review record exists. */}
          <DocumentsSection
            claimNumber={claim.claim_number}
            documents={d?.documents ?? []}
            extractions={extractionStatus}
            onUploadsChanged={extractions.refresh}
          />

          {/* Shown for every claim: reads of the documents uploaded through the API. */}
          <ExtractionSection claimNumber={claim.claim_number} data={extractions} />

          {d ? (
            <>
              <EvidenceSection fields={d.extracted} documents={d.documents} />
              <PolicyChecks checks={d.checks} documents={d.documents} />
              <FlagsSection flags={d.flags} documents={d.documents} />
              <TimelineSection events={d.timeline} localDecisions={localDecisions} />
            </>
          ) : (
            <Panel>
              <EmptyState title="No review record yet">
                Extracted information, checks, and history appear here once the claim has been processed.
              </EmptyState>
            </Panel>
          )}
        </div>

        <div className="space-y-6 lg:col-span-4">
          <PatientStatusCard claim={claim} />
          <ReviewerActions claim={claim} />
          <AuditHistory decisions={claim.decisions} />
        </div>
      </div>
    </div>
  );
}
