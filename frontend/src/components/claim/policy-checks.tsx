import { CHECK_RESULT } from "@/lib/demo/labels";
import type { ClaimDocument, PolicyCheck } from "@/lib/demo/types";
import { EmptyState } from "@/components/ui/states";

import { DetailSection } from "./section";
import { SourceLink } from "./source-link";

const RESULT_ICON: Record<PolicyCheck["result"], string> = {
  pass: "M5 10.5 8.5 14 15 6.5",
  fail: "M6 6l8 8M14 6l-8 8",
  needs_review: "M10 5.5v5.5M10 14.2v.3",
};

export function PolicyChecks({
  checks,
  documents,
}: {
  checks: PolicyCheck[];
  documents: ClaimDocument[];
}) {
  const open = checks.filter((c) => c.result !== "pass").length;
  return (
    <DetailSection
      id="checks"
      title="Policy checks"
      kind="automated"
      aside={open ? `${open} of ${checks.length} need attention` : `${checks.length} passed`}
      intro="Automated checks against the plan, with the exact clause each one relies on. They point a reviewer to what matters; they don't decide coverage."
    >
      {checks.length === 0 ? (
        <EmptyState title="No checks have run">Checks run after documents are read.</EmptyState>
      ) : (
        <ul className="divide-y divide-ink/8">
          {checks.map((c) => {
            const r = CHECK_RESULT[c.result];
            return (
              <li key={c.id} className="px-5 py-4">
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <h3 className="font-semibold">{c.title}</h3>
                  <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${r.className}`}>
                    <svg viewBox="0 0 20 20" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d={RESULT_ICON[c.result]} />
                    </svg>
                    {r.label}
                  </span>
                </div>
                <p className="mt-1 text-sm">{c.explanation}</p>
                <figure className="mt-3 border-l-2 border-dropout/50 pl-3">
                  <blockquote className="text-sm italic">“{c.clause.quote}”</blockquote>
                  <figcaption className="mt-1 text-xs text-muted">
                    Section {c.clause.section},{" "}
                    <SourceLink source={{ documentId: c.clause.documentId, page: c.clause.page }} documents={documents} />
                  </figcaption>
                </figure>
              </li>
            );
          })}
        </ul>
      )}
    </DetailSection>
  );
}
