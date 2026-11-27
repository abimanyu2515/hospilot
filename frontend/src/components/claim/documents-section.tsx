"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useState } from "react";

import { ApiError, type DocumentExtraction, type UploadedDocument } from "@/lib/api";
import { formatFileSize, formatShortDate } from "@/lib/claims";
import { DOCUMENT_KIND_LABEL } from "@/lib/demo/labels";
import type { ClaimDocument, DocumentKind } from "@/lib/demo/types";
import { useClaimDocuments } from "@/lib/use-claim-documents";
import { isActive } from "@/lib/use-claim-extractions";

import { needsLook } from "./extraction-section";

import { DetailSection } from "./section";

const KIND_ORDER = Object.keys(DOCUMENT_KIND_LABEL) as DocumentKind[];

type Row =
  | { origin: "record"; kind: DocumentKind; at: string; doc: ClaimDocument }
  | { origin: "upload"; kind: DocumentKind; at: string; doc: UploadedDocument };

export function DocumentsSection({
  claimNumber,
  documents,
  extractions = {},
  onUploadsChanged,
}: {
  claimNumber: string;
  /** Documents from the synthetic claim record. */
  documents: ClaimDocument[];
  /** Extraction per uploaded document id, for a status line on each upload. */
  extractions?: Record<string, DocumentExtraction>;
  /** Called after an upload is removed, so dependent views can refresh. */
  onUploadsChanged?: () => void;
}) {
  const uploads = useClaimDocuments(claimNumber);
  const uploaded = uploads.state.kind === "ready" ? uploads.state.documents : [];

  const rows: Row[] = [
    ...documents.map((doc): Row => ({ origin: "record", kind: doc.kind, at: doc.receivedAt, doc })),
    ...uploaded.map((doc): Row => ({ origin: "upload", kind: doc.kind, at: doc.created_at, doc })),
  ];
  const groups = KIND_ORDER.map((kind) => ({
    kind,
    rows: rows.filter((r) => r.kind === kind).sort((a, b) => b.at.localeCompare(a.at)),
  })).filter((g) => g.rows.length > 0);

  const uploadHref = `/upload?claim=${encodeURIComponent(claimNumber)}`;

  return (
    <DetailSection
      id="documents"
      title="Documents"
      aside={`${rows.length} on file`}
      intro="Bills, clinical records, prescriptions, and the member's plan, grouped by type. Previews aren't available yet."
    >
      {uploads.state.kind === "loading" && (
        <p role="status" className="border-b border-ink/8 px-5 py-2.5 text-sm text-muted">
          Checking for uploaded documents…
        </p>
      )}
      {uploads.state.kind === "error" && (
        <div role="alert" className="border-b border-ink/8 bg-status-denied/6 px-5 py-2.5 text-sm">
          <span className="font-semibold">Uploaded documents didn&apos;t load.</span> {uploads.state.message}{" "}
          <button type="button" onClick={uploads.retry} className="font-semibold text-action hover:underline">
            Try again
          </button>
        </div>
      )}

      {groups.length === 0 ? (
        uploads.state.kind !== "loading" && (
          <div className="px-5 py-10">
            <p className="font-semibold">No documents yet</p>
            <p className="mt-1 max-w-prose text-sm text-muted">
              Documents appear here once the provider or member sends them, or when you upload them.
            </p>
          </div>
        )
      ) : (
        <div className="divide-y divide-ink/8">
          {groups.map((g) => (
            <section key={g.kind} aria-labelledby={`docs-${g.kind}`}>
              <h3
                id={`docs-${g.kind}`}
                className="bg-ink/[0.03] px-5 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted"
              >
                {DOCUMENT_KIND_LABEL[g.kind]} <span className="font-normal">({g.rows.length})</span>
              </h3>
              <ul className="divide-y divide-ink/8">
                {g.rows.map((r) =>
                  r.origin === "record" ? (
                    <RecordRow key={r.doc.id} doc={r.doc} />
                  ) : (
                    <UploadRow
                      key={r.doc.id}
                      doc={r.doc}
                      extraction={extractions[r.doc.id]}
                      onRemove={async (id) => {
                        await uploads.remove(id);
                        onUploadsChanged?.();
                      }}
                    />
                  ),
                )}
              </ul>
            </section>
          ))}
        </div>
      )}

      <div className="border-t border-ink/8 px-5 py-3">
        <Link href={uploadHref} className="text-sm font-semibold text-action hover:underline">
          Upload claim documents
        </Link>
      </div>
    </DetailSection>
  );
}

function RecordRow({ doc }: { doc: ClaimDocument }) {
  return (
    <li id={`doc-${doc.id}`} className="scroll-mt-24 px-5 py-3.5 target:bg-action/6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="font-semibold">{doc.title}</p>
        <p className="text-sm text-muted">
          {doc.pages} {doc.pages === 1 ? "page" : "pages"}
        </p>
      </div>
      <p className="mt-0.5 text-sm text-muted">
        <span className="font-semibold text-ink">{DOCUMENT_KIND_LABEL[doc.kind]}</span> from {doc.from},
        received {formatShortDate(doc.receivedAt)}
      </p>
    </li>
  );
}

function extractionSummary(e: DocumentExtraction): string {
  if (isActive(e.status)) return "Being read…";
  if (e.status === "done") {
    const flagged = e.fields.filter(needsLook).length;
    return flagged ? `Read, ${flagged} need a look` : "Read";
  }
  if (e.status === "unreadable") return "No readable text";
  if (e.status === "not_configured") return "Not read: extraction isn't set up";
  if (e.status === "failed") return "Couldn't be read";
  return "Not read yet";
}

function UploadRow({
  doc,
  extraction,
  onRemove,
}: {
  doc: UploadedDocument;
  extraction?: DocumentExtraction;
  onRemove: (id: string) => Promise<void>;
}) {
  const { userId } = useAuth();
  const [step, setStep] = useState<"idle" | "confirm" | "removing">("idle");
  const [error, setError] = useState<string | null>(null);
  const who = doc.uploaded_by === userId ? "you" : "a teammate";

  const remove = async () => {
    setStep("removing");
    setError(null);
    try {
      await onRemove(doc.id);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "The document couldn't be removed. Try again.");
      setStep("confirm");
    }
  };

  return (
    <li id={`doc-${doc.id}`} className="scroll-mt-24 px-5 py-3.5 target:bg-action/6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="min-w-0 break-all font-semibold">{doc.original_filename}</p>
        <p className="text-sm text-muted">{formatFileSize(doc.size_bytes)}</p>
      </div>
      <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-sm text-muted">
          <span className="font-semibold text-ink">{DOCUMENT_KIND_LABEL[doc.kind]}</span> uploaded by {who},{" "}
          {formatShortDate(doc.created_at)}
          {extraction && (
            <>
              {" · "}
              <a href={`#extract-${doc.id}`} className="font-semibold text-action hover:underline">
                {extractionSummary(extraction)}
              </a>
            </>
          )}
        </p>
        {step === "idle" ? (
          <button
            type="button"
            onClick={() => setStep("confirm")}
            className="text-sm font-semibold text-action hover:underline"
          >
            Remove<span className="sr-only"> {doc.original_filename}</span>
          </button>
        ) : (
          <span className="flex items-baseline gap-3 text-sm">
            <span>Remove from this claim?</span>
            <button
              type="button"
              onClick={remove}
              disabled={step === "removing"}
              className="font-semibold text-status-denied hover:underline disabled:opacity-60"
            >
              {step === "removing" ? "Removing…" : "Remove"}
              <span className="sr-only"> {doc.original_filename}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setStep("idle");
                setError(null);
              }}
              disabled={step === "removing"}
              className="font-semibold text-action hover:underline disabled:opacity-60"
            >
              Keep
            </button>
          </span>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-sm font-semibold text-status-denied">
          {error}
        </p>
      )}
    </li>
  );
}
