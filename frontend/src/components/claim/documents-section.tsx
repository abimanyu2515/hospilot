import { formatShortDate } from "@/lib/claims";
import { DOCUMENT_KIND_LABEL } from "@/lib/demo/labels";
import type { ClaimDocument } from "@/lib/demo/types";
import { EmptyState } from "@/components/ui/states";

import { DetailSection } from "./section";

export function DocumentsSection({ documents }: { documents: ClaimDocument[] }) {
  return (
    <DetailSection
      id="documents"
      title="Documents"
      aside={`${documents.length} on file`}
      intro="Bills, clinical records, prescriptions, and the member's plan. Previews aren't available in the demo."
    >
      {documents.length === 0 ? (
        <EmptyState
          title="No documents yet"
          action={{ href: "/upload", label: "Upload claim documents" }}
        >
          Documents appear here once the provider or member sends them.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-ink/8">
          {documents.map((d) => (
            <li
              key={d.id}
              id={`doc-${d.id}`}
              className="scroll-mt-24 px-5 py-3.5 target:bg-action/6"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <p className="font-semibold">{d.title}</p>
                <p className="text-sm text-muted">
                  {d.pages} {d.pages === 1 ? "page" : "pages"}
                </p>
              </div>
              <p className="mt-0.5 text-sm text-muted">
                <span className="font-semibold text-ink">{DOCUMENT_KIND_LABEL[d.kind]}</span> from{" "}
                {d.from}, received {formatShortDate(d.receivedAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </DetailSection>
  );
}
