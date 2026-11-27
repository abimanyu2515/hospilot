import type { ClaimDocument, ClaimFlag } from "@/lib/demo/types";
import { EmptyState } from "@/components/ui/states";

import { DetailSection } from "./section";
import { SourceLink } from "./source-link";

const GROUPS: { kind: ClaimFlag["kind"]; title: string }[] = [
  { kind: "missing_document", title: "Missing documents" },
  { kind: "billing_anomaly", title: "Billing anomalies" },
];

export function FlagsSection({
  flags,
  documents,
}: {
  flags: ClaimFlag[];
  documents: ClaimDocument[];
}) {
  const open = flags.filter((f) => !f.resolution).length;
  return (
    <DetailSection
      id="flags"
      title="Flags"
      kind="automated"
      aside={flags.length ? `${open} open` : undefined}
      intro="Raised automatically for a reviewer to confirm or dismiss."
    >
      {flags.length === 0 ? (
        <EmptyState title="No flags">No missing documents or billing anomalies were found.</EmptyState>
      ) : (
        <div className="divide-y divide-ink/8">
          {GROUPS.map((g) => {
            const items = flags.filter((f) => f.kind === g.kind);
            if (items.length === 0) return null;
            return (
              <div key={g.kind} className="px-5 py-4">
                <h3 className="text-sm font-semibold text-muted">{g.title}</h3>
                <ul className="mt-2 space-y-3">
                  {items.map((f) => (
                    <li
                      key={f.id}
                      className={`rounded-md border-l-[3px] py-1 pl-3 ${
                        f.resolution ? "border-ink/15" : "border-status-info"
                      }`}
                    >
                      <p className="font-semibold">
                        {f.title}
                        {f.resolution && <span className="ml-2 text-sm font-normal text-muted">Resolved</span>}
                      </p>
                      <p className="text-sm">{f.detail}</p>
                      {f.source && (
                        <p className="mt-0.5 text-sm">
                          <span className="text-muted">Source: </span>
                          <SourceLink source={f.source} documents={documents} />
                        </p>
                      )}
                      {f.resolution && (
                        <p className="mt-1 text-sm text-muted">
                          <span className="font-semibold text-ink">Reviewer note: </span>
                          {f.resolution}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </DetailSection>
  );
}
