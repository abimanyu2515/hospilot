import { confidenceBand } from "@/lib/demo/labels";
import type { ClaimDocument, ExtractedField } from "@/lib/demo/types";
import { EmptyState } from "@/components/ui/states";

import { DetailSection } from "./section";
import { SourceLink } from "./source-link";

export function EvidenceSection({
  fields,
  documents,
}: {
  fields: ExtractedField[];
  documents: ClaimDocument[];
}) {
  return (
    <DetailSection
      id="extracted"
      title="Extracted information (demo record)"
      kind="evidence"
      intro="Part of this claim's synthetic demo record: values from the documents above, each with where it was found and how confident the extraction is."
    >
      {fields.length === 0 ? (
        <EmptyState title="Nothing extracted yet">
          Values appear here after documents are read.
        </EmptyState>
      ) : (
        <dl className="divide-y divide-ink/8">
          {fields.map((f) => {
            const band = confidenceBand(f.confidence);
            const pct = Math.round(f.confidence * 100);
            return (
              <div
                key={f.label}
                className="grid gap-x-4 gap-y-1 px-5 py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_9rem]"
              >
                <dt className="text-sm text-muted">{f.label}</dt>
                <dd className="min-w-0">
                  <p className="font-semibold break-words">{f.value}</p>
                  <p className="mt-0.5 text-sm">
                    <span className="text-muted">Source: </span>
                    <SourceLink source={f.source} documents={documents} />
                  </p>
                </dd>
                <dd className="sm:text-right">
                  <span className="text-sm">
                    <span className="font-semibold">{band.label}</span>{" "}
                    <span className="text-muted">confidence, {pct}%</span>
                  </span>
                  <span
                    aria-hidden
                    className="mt-1.5 block h-1 w-full overflow-hidden rounded-full bg-ink/8 sm:ml-auto sm:w-28"
                  >
                    <span className={`block h-full ${band.className}`} style={{ width: `${pct}%` }} />
                  </span>
                  {band.hint && <span className="mt-1 block text-xs text-status-denied">{band.hint}</span>}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
    </DetailSection>
  );
}
