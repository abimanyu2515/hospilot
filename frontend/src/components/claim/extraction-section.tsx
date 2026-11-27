"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";

import {
  ApiError,
  type DocumentExtraction,
  type ExtractedFieldOut,
  type ExtractionStatus,
  type ReviewAction,
} from "@/lib/api";
import { formatDateTime } from "@/lib/claims";
import { confidenceBand, DOCUMENT_KIND_LABEL } from "@/lib/demo/labels";
import { isActive, type useClaimExtractions } from "@/lib/use-claim-extractions";
import { KindLabel } from "@/components/ui/kind-label";

import { DetailSection } from "./section";

type Extractions = ReturnType<typeof useClaimExtractions>;

/** A field still needs a reviewer's eye: flagged by automation and not settled by a person. */
export function needsLook(f: ExtractedFieldOut) {
  if (f.review === "marked_uncertain") return true;
  if (f.review === "confirmed" || f.review === "corrected") return false;
  return f.state !== "extracted";
}

const STATUS_TEXT: Record<ExtractionStatus, string> = {
  not_started: "Not read yet",
  queued: "Waiting to be read…",
  running: "Reading the document…",
  done: "Read",
  unreadable: "No readable text",
  not_configured: "Automated extraction isn't set up",
  failed: "Couldn't be read",
};

export function ExtractionSection({ claimNumber, data }: { claimNumber: string; data: Extractions }) {
  const { state } = data;
  const extractions = state.kind === "ready" ? state.extractions : [];
  const flagged = extractions.flatMap((e) => e.fields).filter(needsLook).length;

  return (
    <DetailSection
      id="extracted-uploads"
      title="Extracted from uploads"
      kind="evidence"
      aside={state.kind === "ready" && extractions.length > 0 ? (flagged ? `${flagged} need a look` : "Nothing flagged") : undefined}
      intro="Values read automatically from uploaded documents, with the page and text each came from. Confidence is an automated estimate. Check flagged values against the source, and correct anything that's wrong before it's used in later checks."
    >
      {state.kind === "loading" && (
        <p role="status" className="px-5 py-4 text-sm text-muted">
          Loading extracted information…
        </p>
      )}
      {state.kind === "error" && (
        <div role="alert" className="bg-status-denied/6 px-5 py-4 text-sm">
          <span className="font-semibold">Extracted information didn&apos;t load.</span> {state.message}{" "}
          <button type="button" onClick={data.retry} className="font-semibold text-action hover:underline">
            Try again
          </button>
        </div>
      )}
      {state.kind === "ready" && extractions.length === 0 && (
        <div className="px-5 py-10">
          <p className="font-semibold">No uploaded documents yet</p>
          <p className="mt-1 max-w-prose text-sm text-muted">
            Upload a bill, discharge summary, prescription, or policy and it&apos;s read automatically.{" "}
            <Link
              href={`/upload?claim=${encodeURIComponent(claimNumber)}`}
              className="font-semibold text-action hover:underline"
            >
              Upload claim documents
            </Link>
          </p>
        </div>
      )}
      {extractions.length > 0 && (
        <div className="divide-y divide-ink/10">
          {extractions.map((e) => (
            <DocumentBlock key={e.document_id} extraction={e} data={data} />
          ))}
        </div>
      )}
    </DetailSection>
  );
}

function DocumentBlock({ extraction: e, data }: { extraction: DocumentExtraction; data: Extractions }) {
  const [rerun, setRerun] = useState<{ step: "idle" | "starting" } | { step: "confirm"; message: string }>({
    step: "idle",
  });
  const [error, setError] = useState<string | null>(null);
  const active = isActive(e.status);
  const problem = e.status === "unreadable" || e.status === "not_configured" || e.status === "failed";

  const start = async (force: boolean) => {
    setRerun({ step: "starting" });
    setError(null);
    try {
      await data.rerun(e.document_id, force);
      setRerun({ step: "idle" });
    } catch (err) {
      if (err instanceof ApiError && err.status === 409 && !force && err.message.includes("reviewed")) {
        setRerun({ step: "confirm", message: err.message });
        return;
      }
      setError(err instanceof ApiError ? err.message : "The document couldn't be read again. Try again.");
      setRerun({ step: "idle" });
    }
  };

  const flagged = e.fields.filter(needsLook).length;
  const summary =
    e.status === "done"
      ? `${e.fields.length} ${e.fields.length === 1 ? "value" : "values"}${flagged ? `, ${flagged} need a look` : ""}`
      : STATUS_TEXT[e.status];

  return (
    <article id={`extract-${e.document_id}`} aria-labelledby={`extract-${e.document_id}-name`} className="scroll-mt-24">
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 bg-ink/[0.03] px-5 py-3">
        <div className="min-w-0">
          <h3 id={`extract-${e.document_id}-name`} className="font-semibold break-all">
            <a href={`#doc-${e.document_id}`} className="hover:underline">
              {e.original_filename}
            </a>
          </h3>
          <p className="text-sm text-muted">
            <span className="font-semibold text-ink">{DOCUMENT_KIND_LABEL[e.kind]}</span>
            {e.page_count ? `, ${e.page_count} ${e.page_count === 1 ? "page" : "pages"}` : ""}
            {" · "}
            <span role={active ? "status" : undefined} className={problem ? "font-semibold text-status-denied" : undefined}>
              {summary}
            </span>
            {e.status === "done" && e.finished_at && <> · {formatDateTime(e.finished_at)}</>}
          </p>
        </div>
        {!active &&
          (rerun.step === "confirm" ? (
            <div className="max-w-sm text-sm" role="alert">
              <p>{rerun.message}</p>
              <div className="mt-1.5 flex gap-3">
                <button type="button" onClick={() => start(true)} className="font-semibold text-status-denied hover:underline">
                  Read again and replace
                </button>
                <button type="button" onClick={() => setRerun({ step: "idle" })} className="font-semibold text-action hover:underline">
                  Keep reviews
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => start(false)}
              disabled={rerun.step === "starting"}
              className="text-sm font-semibold text-action hover:underline disabled:opacity-60"
            >
              {rerun.step === "starting" ? "Starting…" : e.status === "not_started" ? "Read document" : "Run again"}
              <span className="sr-only"> for {e.original_filename}</span>
            </button>
          ))}
      </header>

      {error && (
        <p role="alert" className="px-5 pt-3 text-sm font-semibold text-status-denied">
          {error}
        </p>
      )}

      {e.status !== "done" && e.detail && !active && (
        <p className="max-w-prose px-5 py-3 text-sm">{e.detail}</p>
      )}
      {active && (
        <p className="px-5 py-3 text-sm text-muted">
          Values appear here when reading finishes. This usually takes a few seconds.
        </p>
      )}

      {e.status === "done" && (
        <>
          {e.detail && <p className="max-w-prose px-5 pt-3 text-sm text-status-info">{e.detail}</p>}
          {e.fields.length === 0 ? (
            <p className="px-5 py-3 text-sm text-muted">No values were read from this document.</p>
          ) : (
            <dl className="divide-y divide-ink/8">
              {e.fields.map((f) => (
                <FieldRow key={f.id} field={f} filename={e.original_filename} onReview={data.review} />
              ))}
            </dl>
          )}
        </>
      )}
    </article>
  );
}

function Highlight({ text, value }: { text: string; value: string | null }) {
  const at = value ? text.toLowerCase().indexOf(value.toLowerCase()) : -1;
  if (!value || at === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded-sm bg-dropout/12 px-0.5 text-ink">{text.slice(at, at + value.length)}</mark>
      {text.slice(at + value.length)}
    </>
  );
}

type Mode = "view" | "edit" | "uncertain";

function FieldRow({
  field: f,
  filename,
  onReview,
}: {
  field: ExtractedFieldOut;
  filename: string;
  onReview: Extractions["review"];
}) {
  const { userId } = useAuth();
  const inputId = useId();
  const [mode, setMode] = useState<Mode>("view");
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const label = f.position > 0 ? `${f.label} (${f.position + 1})` : f.label;
  const who = f.reviewed_by && f.reviewed_by === userId ? "you" : "a teammate";
  const band = confidenceBand(f.confidence);
  const pct = Math.round(f.confidence * 100);
  const flagged = needsLook(f);

  const open = (next: Mode) => {
    setMode(next);
    setError(null);
    setValue(f.corrected_value ?? f.value ?? "");
    setNote(f.review_note ?? "");
  };

  const save = async (action: ReviewAction, body: { value?: string; note?: string } = {}) => {
    setSaving(true);
    setError(null);
    try {
      await onReview(f.id, { action, ...body });
      setMode("view");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "The review couldn't be saved. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-x-4 gap-y-1 px-5 py-3.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_9rem]">
      <dt className="text-sm text-muted">
        {label}
        {flagged && (
          <span className="mt-1 block w-fit rounded bg-status-info/10 px-1.5 py-0.5 text-xs font-semibold text-status-info">
            Needs a look
          </span>
        )}
      </dt>

      <dd className="min-w-0">
        {f.review === "corrected" ? (
          <>
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-semibold break-words">{f.corrected_value}</span>
              <KindLabel kind="decision">{`Corrected by ${who}`}</KindLabel>
            </p>
            <p className="mt-0.5 text-sm text-muted">
              Read from the document as <span className="text-ink">{f.value ?? "nothing (not found)"}</span>
            </p>
          </>
        ) : f.value !== null ? (
          <p className="font-semibold break-words">{f.value}</p>
        ) : (
          <p className="font-semibold text-muted">Not found in this document</p>
        )}

        {f.snippet && (
          <figure className="mt-1.5 text-sm">
            <blockquote className="border-l-2 border-dropout/40 pl-2.5 text-ink/85">
              <Highlight text={f.snippet} value={f.value} />
            </blockquote>
            <figcaption className="mt-0.5">
              <span className="text-muted">Source: </span>
              <a
                href={`#doc-${f.document_id}`}
                className="text-dropout underline decoration-dropout/40 underline-offset-2 hover:decoration-dropout"
              >
                {filename}
                {f.page ? `, p. ${f.page}` : ""}
              </a>
            </figcaption>
          </figure>
        )}

        {f.reason && f.review !== "corrected" && f.review !== "confirmed" && (
          <p className="mt-1.5 max-w-prose text-sm">{f.reason}</p>
        )}
        {(f.review === "confirmed" || f.review === "marked_uncertain") && (
          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm">
            <KindLabel kind="decision">
              {f.review === "confirmed" ? `Confirmed by ${who}` : `Marked uncertain by ${who}`}
            </KindLabel>
            {f.reviewed_at && <span className="text-muted">{formatDateTime(f.reviewed_at)}</span>}
          </p>
        )}
        {f.review_note && mode === "view" && (
          <p className="mt-1 text-sm">
            <span className="text-muted">Note: </span>
            {f.review_note}
          </p>
        )}

        {mode === "view" ? (
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <ActionButton onClick={() => open("edit")} disabled={saving} label={label}>
              {f.review === "corrected" ? "Edit correction" : "Correct"}
            </ActionButton>
            {f.review !== "confirmed" && (
              <ActionButton onClick={() => save("confirm")} disabled={saving} label={label}>
                {f.value === null && f.review !== "corrected" ? "Confirm it's missing" : "Confirm"}
              </ActionButton>
            )}
            {f.review !== "marked_uncertain" && (
              <ActionButton onClick={() => open("uncertain")} disabled={saving} label={label}>
                Mark uncertain
              </ActionButton>
            )}
            {f.review && (
              <ActionButton onClick={() => save("clear")} disabled={saving} label={label}>
                Undo review
              </ActionButton>
            )}
          </div>
        ) : (
          <form
            className="mt-2 space-y-2"
            onSubmit={(ev) => {
              ev.preventDefault();
              void (mode === "edit" ? save("correct", { value, note }) : save("mark_uncertain", { note }));
            }}
          >
            {mode === "edit" && (
              <div>
                <label htmlFor={`${inputId}-value`} className="block text-sm font-semibold">
                  Corrected value
                </label>
                <input
                  id={`${inputId}-value`}
                  value={value}
                  onChange={(ev) => setValue(ev.target.value)}
                  maxLength={500}
                  autoFocus
                  className="mt-1 w-full rounded-md border border-ink/20 px-2.5 py-1.5 text-sm"
                />
              </div>
            )}
            <div>
              <label htmlFor={`${inputId}-note`} className="block text-sm font-semibold">
                {mode === "edit" ? "Note (optional)" : "What's uncertain? (optional)"}
              </label>
              <input
                id={`${inputId}-note`}
                value={note}
                onChange={(ev) => setNote(ev.target.value)}
                maxLength={500}
                autoFocus={mode === "uncertain"}
                className="mt-1 w-full rounded-md border border-ink/20 px-2.5 py-1.5 text-sm"
              />
            </div>
            <div className="flex gap-3 text-sm">
              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-action px-3 py-1.5 font-semibold text-paper hover:bg-action/90 disabled:opacity-60"
              >
                {saving ? "Saving…" : mode === "edit" ? "Save correction" : "Mark uncertain"}
              </button>
              <button
                type="button"
                onClick={() => setMode("view")}
                disabled={saving}
                className="font-semibold text-action hover:underline disabled:opacity-60"
              >
                Cancel
              </button>
            </div>
          </form>
        )}
        {error && (
          <p role="alert" className="mt-1 text-sm font-semibold text-status-denied">
            {error}
          </p>
        )}
      </dd>

      <dd className="sm:text-right">
        {f.state === "not_found" ? (
          <span className="text-sm text-muted">No value read</span>
        ) : (
          <>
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
          </>
        )}
      </dd>
    </div>
  );
}

function ActionButton({
  onClick,
  disabled,
  label,
  children,
}: {
  onClick: () => void;
  disabled: boolean;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="font-semibold text-action hover:underline disabled:opacity-60"
    >
      {children}
      <span className="sr-only"> {label}</span>
    </button>
  );
}
