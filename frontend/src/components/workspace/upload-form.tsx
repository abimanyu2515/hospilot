"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState, type DragEvent } from "react";

import { ApiError, UPLOAD_KINDS, uploadClaimDocument, type UploadKind } from "@/lib/api";
import { formatFileSize } from "@/lib/claims";
import { DOCUMENT_KIND_LABEL } from "@/lib/demo/labels";
import type { WorkspaceClaim } from "@/lib/demo/types";
import { useClaimDocuments } from "@/lib/use-claim-documents";
import { Panel } from "@/components/ui/page-header";
import { WithClaims } from "@/components/ui/states";

// Keep in sync with backend/app/documents.py (the server re-checks everything).
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_FILES = 10;
const ACCEPT = [".pdf", ".jpg", ".jpeg", ".png", ".tif", ".tiff"];
const CONCURRENCY = 2;

type ItemStatus = "invalid" | "ready" | "uploading" | "done" | "failed";

interface Item {
  key: string;
  file: File;
  kind: UploadKind;
  status: ItemStatus;
  /** Why the file can't be uploaded (invalid) or why the upload failed. */
  message?: string;
  progress: number;
  /** Claim the file went to, once uploaded. */
  claimNumber?: string;
}

function check(file: File): string | undefined {
  const dot = file.name.lastIndexOf(".");
  const ext = dot > 0 ? file.name.slice(dot).toLowerCase() : "";
  if (!ACCEPT.includes(ext)) return "This file type isn't supported. Save or scan it as a PDF, JPG, PNG, or TIFF, then add it again.";
  if (file.size > MAX_BYTES) return "This file is over 20 MB. Split or compress it, then add it again.";
  if (file.size === 0) return "This file is empty. Check that it saved correctly, then add it again.";
  return undefined;
}

function summarize(items: Item[]): string {
  const count = (s: ItemStatus) => items.filter((i) => i.status === s).length;
  const parts = [
    count("done") && `${count("done")} uploaded`,
    count("uploading") && `${count("uploading")} uploading`,
    count("failed") && `${count("failed")} failed`,
    count("ready") && `${count("ready")} ready`,
    count("invalid") && `${count("invalid")} can't be uploaded`,
  ].filter(Boolean);
  return parts.join(", ");
}

export function UploadForm() {
  return <WithClaims loadingLabel="Loading claims">{(claims) => <Form claims={claims} />}</WithClaims>;
}

function Form({ claims }: { claims: WorkspaceClaim[] }) {
  const { getToken } = useAuth();
  const params = useSearchParams();
  const preselect = params.get("claim");
  const [claimNumber, setClaimNumber] = useState(
    claims.some((c) => c.claim_number === preselect) ? (preselect as string) : "",
  );
  const [defaultKind, setDefaultKind] = useState<UploadKind>("bill");
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [claimError, setClaimError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const claimRef = useRef<HTMLSelectElement>(null);
  const ids = { claim: useId(), kind: useId(), files: useId(), hint: useId(), claimError: useId() };

  const claim = claims.find((c) => c.claim_number === claimNumber);
  const missing = (claim?.detail?.flags ?? []).filter((f) => f.kind === "missing_document" && !f.resolution);
  const onFile = useClaimDocuments(claimNumber || null);
  const refreshOnFile = onFile.refresh;

  const busy = items.some((i) => i.status === "uploading");
  const pending = items.filter((i) => i.status !== "done");
  const readyCount = items.filter((i) => i.status === "ready").length;

  // Leaving mid-upload would cancel it; ask first.
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const patch = useCallback((key: string, change: Partial<Item>) => {
    setItems((prev) => prev.map((i) => (i.key === key ? { ...i, ...change } : i)));
  }, []);

  const add = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const incoming = Array.from(list).filter(
      (file) => !items.some((i) => i.key === `${file.name}-${file.size}-${file.lastModified}`),
    );
    const room = Math.max(0, MAX_FILES - pending.length);
    const accepted = incoming.slice(0, room);
    const skipped = incoming.length - accepted.length;
    setNotice(
      skipped > 0
        ? `${skipped} ${skipped === 1 ? "file wasn't" : "files weren't"} added. You can upload up to ${MAX_FILES} files at a time: upload or remove some, then add the rest.`
        : null,
    );
    setItems((prev) => [
      ...prev,
      ...accepted.map((file): Item => {
        const problem = check(file);
        return {
          key: `${file.name}-${file.size}-${file.lastModified}`,
          file,
          kind: defaultKind,
          status: problem ? "invalid" : "ready",
          message: problem,
          progress: 0,
        };
      }),
    ]);
  };

  const uploadOne = useCallback(
    async (item: Item, target: string) => {
      patch(item.key, { status: "uploading", progress: 0, message: undefined });
      try {
        const token = await getToken();
        if (!token) throw new ApiError("Your session has ended. Sign in again, then retry.", 401);
        await uploadClaimDocument(token, target, item.kind, item.file, {
          onProgress: (fraction) => patch(item.key, { progress: fraction }),
        });
        patch(item.key, { status: "done", progress: 1, claimNumber: target });
        refreshOnFile();
      } catch (error) {
        patch(item.key, {
          status: "failed",
          message:
            error instanceof ApiError ? error.message : "The upload didn't finish. Check your connection and retry.",
        });
      }
    },
    [getToken, patch, refreshOnFile],
  );

  const uploadAll = async () => {
    if (!claimNumber) {
      setClaimError(true);
      claimRef.current?.focus();
      return;
    }
    const queue = items.filter((i) => i.status === "ready");
    const target = claimNumber;
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) await uploadOne(next, target);
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    if (!busy) add(e.dataTransfer.files);
  };

  const fieldClass =
    "mt-1 block w-full rounded-md border-0 bg-paper px-3 py-2 text-sm ring-1 ring-inset ring-ink/15 focus:ring-2 focus:ring-action focus-visible:outline-none disabled:opacity-60";
  const summary = summarize(items);
  const failedCount = items.filter((i) => i.status === "failed").length;

  return (
    <div className="grid items-start gap-6 lg:grid-cols-12">
      <Panel className="lg:col-span-8">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void uploadAll();
          }}
          className="space-y-6 p-5 sm:p-6"
          noValidate
        >
          <p className="rounded-md bg-status-info/8 px-3 py-2.5 text-sm text-ink ring-1 ring-inset ring-status-info/30">
            <span className="font-semibold">Use synthetic or sample documents only.</span> This is a demo
            workspace. Don&apos;t upload real patient records.
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor={ids.claim} className="text-sm font-semibold">
                Claim
              </label>
              <select
                ref={claimRef}
                id={ids.claim}
                value={claimNumber}
                disabled={busy}
                aria-invalid={claimError || undefined}
                aria-describedby={claimError ? ids.claimError : undefined}
                onChange={(e) => {
                  setClaimNumber(e.target.value);
                  setClaimError(false);
                }}
                className={fieldClass}
              >
                <option value="">Choose a claim</option>
                {claims.map((c) => (
                  <option key={c.claim_number} value={c.claim_number}>
                    {c.claim_number}, {c.provider_name}
                  </option>
                ))}
              </select>
              {claimError && (
                <p id={ids.claimError} className="mt-1 text-sm font-semibold text-status-denied">
                  Choose the claim these documents belong to.
                </p>
              )}
            </div>
            <div>
              <label htmlFor={ids.kind} className="text-sm font-semibold">
                Document type for new files
              </label>
              <select
                id={ids.kind}
                value={defaultKind}
                onChange={(e) => setDefaultKind(e.target.value as UploadKind)}
                className={fieldClass}
              >
                {UPLOAD_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {DOCUMENT_KIND_LABEL[k]}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted">You can change it for each file below.</p>
            </div>
          </div>

          <div>
            <p id={ids.files} className="text-sm font-semibold">
              Files
            </p>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!busy) setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`mt-1 rounded-lg border-2 border-dashed px-5 py-8 text-center transition-colors ${
                dragging ? "border-action bg-action/6" : "border-ink/15"
              }`}
            >
              <p className="font-semibold">Drag files here</p>
              <p id={ids.hint} className="mt-1 text-sm text-muted">
                PDF, JPG, PNG, or TIFF, up to 20 MB each, {MAX_FILES} files at a time
              </p>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={busy}
                aria-describedby={`${ids.files} ${ids.hint}`}
                className="mt-3 rounded-md bg-paper px-3.5 py-2 text-sm font-semibold ring-1 ring-inset ring-ink/20 hover:ring-ink/40 disabled:opacity-60"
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
            {notice && (
              <p role="alert" className="mt-2 text-sm font-semibold text-status-denied">
                {notice}
              </p>
            )}

            {items.length > 0 && (
              <ul aria-label="Chosen files" className="mt-3 divide-y divide-ink/8 rounded-md ring-1 ring-ink/10">
                {items.map((item) => (
                  <FileRow
                    key={item.key}
                    item={item}
                    queued={busy && item.status === "ready"}
                    onKind={(kind) => patch(item.key, { kind })}
                    onRemove={() => setItems((prev) => prev.filter((i) => i.key !== item.key))}
                    onRetry={() => {
                      if (!claimNumber) {
                        setClaimError(true);
                        claimRef.current?.focus();
                        return;
                      }
                      void uploadOne(item, claimNumber);
                    }}
                  />
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={busy || readyCount === 0}
              className="rounded-md bg-action px-4 py-2.5 text-sm font-semibold text-paper hover:bg-action/90 disabled:cursor-not-allowed disabled:bg-action/40"
            >
              {busy ? "Uploading…" : readyCount > 1 ? `Upload ${readyCount} files` : "Upload"}
            </button>
            {items.some((i) => i.status === "done") && !busy && (
              <button
                type="button"
                onClick={() => setItems((prev) => prev.filter((i) => i.status !== "done"))}
                className="text-sm font-semibold text-action hover:underline"
              >
                Clear uploaded files
              </button>
            )}
            <p aria-live="polite" className="text-sm text-muted">
              {summary}
              {summary && failedCount > 0 && !busy && ". Retry the failed files or remove them."}
              {!summary && "Add files to upload."}
            </p>
          </div>
        </form>
      </Panel>

      <aside aria-label="About this claim" className="space-y-6 lg:col-span-4">
        <Panel className="p-5">
          <h2 className="font-semibold">What this claim needs</h2>
          {!claim ? (
            <p className="mt-1 text-sm text-muted">Choose a claim to see which documents are missing.</p>
          ) : missing.length === 0 ? (
            <p className="mt-1 text-sm text-muted">{claim.claim_number} has no missing documents flagged.</p>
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
        </Panel>

        {claim && (
          <Panel className="p-5">
            <h2 className="font-semibold">Uploaded to {claim.claim_number}</h2>
            <p className="mt-1 text-sm text-muted">
              Each file is read automatically. Results appear on the claim, under Extracted from uploads.
            </p>
            {onFile.state.kind === "loading" && <p className="mt-1 text-sm text-muted">Loading…</p>}
            {onFile.state.kind === "error" && (
              <p role="alert" className="mt-1 text-sm">
                {onFile.state.message}{" "}
                <button type="button" onClick={onFile.retry} className="font-semibold text-action hover:underline">
                  Try again
                </button>
              </p>
            )}
            {onFile.state.kind === "ready" &&
              (onFile.state.documents.length === 0 ? (
                <p className="mt-1 text-sm text-muted">Nothing uploaded yet.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {onFile.state.documents.map((d) => (
                    <li key={d.id} className="text-sm">
                      <span className="block truncate font-semibold">{d.original_filename}</span>
                      <span className="text-muted">
                        {DOCUMENT_KIND_LABEL[d.kind]}, {formatFileSize(d.size_bytes)}
                      </span>
                    </li>
                  ))}
                </ul>
              ))}
            <Link
              href={`/claims/${claim.claim_number}#documents`}
              className="mt-4 inline-block text-sm font-semibold text-action hover:underline"
            >
              See all documents on {claim.claim_number}
            </Link>
          </Panel>
        )}
      </aside>
    </div>
  );
}

function FileRow({
  item,
  queued,
  onKind,
  onRemove,
  onRetry,
}: {
  item: Item;
  /** Waiting in the running batch: the batch already holds its file and type. */
  queued: boolean;
  onKind: (kind: UploadKind) => void;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const kindId = useId();
  const percent = Math.round(item.progress * 100);
  const locked = queued || item.status === "uploading" || item.status === "done";

  return (
    <li className="px-3 py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{item.file.name}</p>
          <p className="text-xs text-muted">{formatFileSize(item.file.size)}</p>
        </div>

        {item.status !== "invalid" && (
          <div className="shrink-0">
            <label htmlFor={kindId} className="sr-only">
              Document type for {item.file.name}
            </label>
            <select
              id={kindId}
              value={item.kind}
              disabled={locked}
              onChange={(e) => onKind(e.target.value as UploadKind)}
              className="rounded-md border-0 bg-paper px-2 py-1 text-sm ring-1 ring-inset ring-ink/15 focus:ring-2 focus:ring-action focus-visible:outline-none disabled:opacity-60"
            >
              {UPLOAD_KINDS.map((k) => (
                <option key={k} value={k}>
                  {DOCUMENT_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex shrink-0 items-center gap-3">
          {item.status === "failed" && (
            <button type="button" onClick={onRetry} className="text-sm font-semibold text-action hover:underline">
              Retry<span className="sr-only"> {item.file.name}</span>
            </button>
          )}
          {!locked && (
            <button type="button" onClick={onRemove} className="text-sm font-semibold text-action hover:underline">
              Remove<span className="sr-only"> {item.file.name}</span>
            </button>
          )}
        </div>
      </div>

      {item.status === "uploading" && (
        <div className="mt-2 flex items-center gap-2">
          <progress
            value={percent}
            max={100}
            aria-label={`Uploading ${item.file.name}`}
            className="h-1.5 flex-1 overflow-hidden rounded-full [&::-moz-progress-bar]:bg-action [&::-webkit-progress-bar]:bg-ink/10 [&::-webkit-progress-value]:bg-action"
          />
          <span className="w-10 text-right text-xs tabular-nums text-muted">{percent}%</span>
        </div>
      )}
      {item.status === "ready" && (
        <p className="mt-1 text-xs text-muted">{queued ? "Waiting to upload" : "Ready to upload"}</p>
      )}
      {item.status === "done" && (
        <p className="mt-1 text-xs font-semibold text-status-approved">
          Uploaded to{" "}
          <Link href={`/claims/${item.claimNumber}#documents`} className="underline underline-offset-2">
            {item.claimNumber}
          </Link>{" "}
          as {DOCUMENT_KIND_LABEL[item.kind].toLowerCase()}
        </p>
      )}
      {(item.status === "invalid" || item.status === "failed") && (
        <p className="mt-1 text-xs font-semibold text-status-denied">
          {item.status === "failed" && "Upload failed. "}
          {item.message}
        </p>
      )}
    </li>
  );
}
