import type { ClaimDocument, SourceRef } from "@/lib/demo/types";

/** "Itemized bill, p. 1, line 3": jumps to the document in the Documents list. */
export function SourceLink({
  source,
  documents,
}: {
  source: Pick<SourceRef, "documentId" | "page"> & { locator?: string };
  documents: ClaimDocument[];
}) {
  const doc = documents.find((d) => d.id === source.documentId);
  const where = [`p. ${source.page}`, source.locator].filter(Boolean).join(", ");
  return (
    <a
      href={`#doc-${source.documentId}`}
      className="text-dropout underline decoration-dropout/40 underline-offset-2 hover:decoration-dropout"
    >
      {doc?.title ?? "Unknown document"}, {where}
    </a>
  );
}
