"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useId, useRef, useState, type DragEvent } from "react";

import { DOCUMENT_KIND_LABEL } from "@/lib/demo/labels";
import type { DocumentKind, WorkspaceClaim } from "@/lib/demo/types";
import { Panel } from "@/components/ui/page-header";
import { WithClaims } from "@/components/ui/states";

const MAX_BYTES = 20 * 1024 * 1024;
const ACCEPT = [".pdf", ".jpg", ".jpeg", ".png", ".tif", ".tiff"];
const KINDS: DocumentKind[] = ["bill", "discharge_summary", "prescription", "policy", "clinical_note", "referral"];

interface Picked {
  key: string;
  file: File;
  problem?: string;
}

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function check(file: File): string | undefined {
  const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  if (!ACCEPT.includes(ext)) return "Use a PDF, JPG, PNG, or TIFF file.";
  if (file.size > MAX_BYTES) return "Files must be 20 MB or smaller.";
  if (file.size === 0) return "This file is empty.";
  return undefined;
}

export function UploadForm() {
  return <WithClaims loadingLabel="Loading claims">{(claims) => <Form claims={claims} />}</WithClaims>;
}

function Form({ claims }: { claims: WorkspaceClaim[] }) {
  const params = useSearchParams();
  const preselect = params.get("claim");
  const [claimNumber, setClaimNumber] = useState(
    claims.some((c) => c.claim_number === preselect) ? (preselect as string) : "",
  );
  const [kind, setKind] = useState<DocumentKind>("bill");
  const [files, setFiles] = useState<Picked[]>([]);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const ids = { claim: useId(), kind: useId(), files: useId(), notice: useId() };

  const claim = claims.find((c) => c.claim_number === claimNumber);
  const missing = (claim?.detail?.flags ?? []).filter((f) => f.kind === "missing_document" && !f.resolution);

  const add = (list: FileList | null) => {
    if (!list) return;
    const picked = Array.from(list).map((file) => ({
      key: `${file.name}-${file.size}-${file.lastModified}`,
      file,
      problem: check(file),
    }));
    setFiles((prev) => [...prev, ...picked.filter((p) => !prev.some((q) => q.key === p.key))]);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    add(e.dataTransfer.files);
  };

  const fieldClass =
    "mt-1 block w-full rounded-md border-0 bg-paper px-3 py-2 text-sm ring-1 ring-inset ring-ink/15 focus:ring-2 focus:ring-action focus-visible:outline-none";

  return (
    <div className="grid items-start gap-6 lg:grid-cols-12">
      <Panel className="lg:col-span-8">
        <form onSubmit={(e) => e.preventDefault()} className="space-y-6 p-5 sm:p-6">
          <p
            id={ids.notice}
            className="rounded-md bg-status-info/8 px-3 py-2.5 text-sm text-ink ring-1 ring-inset ring-status-info/30"
          >
            <span className="font-semibold">Uploading isn&apos;t connected yet.</span> You can choose and check
            files here, but they stay in this browser and aren&apos;t sent anywhere.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={ids.claim} className="text-sm font-semibold">
                Claim
              </label>
              <select id={ids.claim} value={claimNumber} onChange={(e) => setClaimNumber(e.target.value)} className={fieldClass}>
                <option value="">Choose a claim</option>
                {claims.map((c) => (
                  <option key={c.claim_number} value={c.claim_number}>
                    {c.claim_number}, {c.provider_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={ids.kind} className="text-sm font-semibold">
                Document type
              </label>
              <select id={ids.kind} value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)} className={fieldClass}>
                {KINDS.map((k) => (
                  <option key={k} value={k}>
                    {DOCUMENT_KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <p id={ids.files} className="text-sm font-semibold">
              Files
            </p>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`mt-1 rounded-lg border-2 border-dashed px-5 py-8 text-center transition-colors ${
                dragging ? "border-action bg-action/6" : "border-ink/15"
              }`}
            >
              <p className="font-semibold">Drag files here</p>
              <p className="mt-1 text-sm text-muted">PDF, JPG, PNG, or TIFF, up to 20 MB each</p>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                aria-describedby={ids.files}
                className="mt-3 rounded-md bg-paper px-3.5 py-2 text-sm font-semibold ring-1 ring-inset ring-ink/20 hover:ring-ink/40"
              >
                Choose files
              </button>
              <input
                ref={inputRef}
                type="file"
                multiple
                accept={ACCEPT.join(",")}
                className="sr-only"
                tabIndex={-1}
                aria-hidden
                onChange={(e) => {
                  add(e.target.files);
                  e.target.value = "";
                }}
              />
            </div>

            {files.length > 0 && (
              <ul aria-label="Chosen files" className="mt-3 divide-y divide-ink/8 rounded-md ring-1 ring-ink/10">
                {files.map((p) => (
                  <li key={p.key} className="flex items-start justify-between gap-3 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{p.file.name}</p>
                      <p className="text-xs text-muted">
                        {DOCUMENT_KIND_LABEL[kind]}, {formatSize(p.file.size)}
                      </p>
                      {p.problem && <p className="text-xs font-semibold text-status-denied">{p.problem}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((q) => q.key !== p.key))}
                      className="shrink-0 text-sm font-semibold text-action hover:underline"
                    >
                      Remove<span className="sr-only"> {p.file.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled
              aria-describedby={ids.notice}
              className="cursor-not-allowed rounded-md bg-action/40 px-4 py-2.5 text-sm font-semibold text-paper"
            >
              Upload
            </button>
            <span className="text-sm text-muted">Available once the upload API exists.</span>
          </div>
        </form>
      </Panel>

      <aside aria-labelledby="needs-heading" className="lg:col-span-4">
        <Panel className="p-5">
          <h2 id="needs-heading" className="font-semibold">
            What this claim needs
          </h2>
          {!claim ? (
            <p className="mt-1 text-sm text-muted">Choose a claim to see which documents are missing.</p>
          ) : missing.length === 0 ? (
            <p className="mt-1 text-sm text-muted">
              {claim.claim_number} has no missing documents flagged.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {missing.map((f) => (
                <li key={f.id} className="border-l-[3px] border-status-info pl-3">
                  <p className="text-sm font-semibold">{f.title}</p>
                  <p className="text-sm text-muted">{f.detail}</p>
                </li>
              ))}
            </ul>
          )}
          {claim && (
            <Link
              href={`/claims/${claim.claim_number}#documents`}
              className="mt-4 inline-block text-sm font-semibold text-action hover:underline"
            >
              Open {claim.claim_number}
            </Link>
          )}
        </Panel>
      </aside>
    </div>
  );
}
