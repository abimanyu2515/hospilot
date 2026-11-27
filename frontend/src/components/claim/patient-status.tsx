import { formatShortDate } from "@/lib/claims";
import type { PatientStatus, ReviewerDecision, WorkspaceClaim } from "@/lib/demo/types";
import { Panel } from "@/components/ui/page-header";

/** What the member is told. A reviewer decision updates "next" in plain language. */
function statusFor(claim: WorkspaceClaim): PatientStatus | null {
  const base = claim.detail?.patient;
  if (!base) return null;
  const latest: ReviewerDecision | undefined = claim.decisions.find((d) => d.origin === "local");
  if (!latest) return base;
  switch (latest.action) {
    case "approve":
      return {
        covered: base.covered,
        missing: [],
        nextActor: "ClearClaim",
        nextStep: `Your claim was approved on ${formatShortDate(latest.at)}. Payment to ${claim.provider_name} is being processed.`,
      };
    case "reject":
      return {
        covered: base.covered,
        missing: [],
        nextActor: "You",
        nextStep: "Your claim wasn't approved. You can appeal within 180 days; your letter explains why.",
      };
    case "request_info":
      return {
        ...base,
        nextActor: claim.provider_name,
        nextStep: `On ${formatShortDate(latest.at)} we asked ${claim.provider_name} for more information.`,
        delay: base.delay ?? "We need more information before we can decide.",
      };
  }
}

export function PatientStatusCard({ claim }: { claim: WorkspaceClaim }) {
  const status = statusFor(claim);
  return (
    <section aria-labelledby="patient-heading">
      <Panel className="overflow-hidden">
        <div className="border-b border-ink/8 bg-status-approved/6 px-5 py-4">
          <h2 id="patient-heading" className="text-lg font-semibold">
            Status in plain language
          </h2>
          <p className="text-sm text-muted">What the member sees about this claim.</p>
        </div>
        {!status ? (
          <p className="px-5 py-5 text-sm text-muted">No member summary is available for this claim.</p>
        ) : (
          <dl className="space-y-4 px-5 py-5">
            <div>
              <dt className="text-sm font-semibold text-muted">What&apos;s covered</dt>
              <dd className="mt-0.5">{status.covered}</dd>
            </div>
            <div>
              <dt className="text-sm font-semibold text-muted">What&apos;s missing</dt>
              <dd className="mt-0.5">
                {status.missing.length === 0 ? (
                  "Nothing. We have what we need."
                ) : (
                  <ul className="list-disc space-y-1 pl-5">
                    {status.missing.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-sm font-semibold text-muted">Who acts next</dt>
              <dd className="mt-0.5">
                <span className="font-semibold">{status.nextActor}.</span> {status.nextStep}
              </dd>
            </div>
            {status.delay && (
              <div>
                <dt className="text-sm font-semibold text-muted">Why it may take longer</dt>
                <dd className="mt-0.5">{status.delay}</dd>
              </div>
            )}
          </dl>
        )}
      </Panel>
    </section>
  );
}
