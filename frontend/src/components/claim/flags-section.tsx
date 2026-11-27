"use client";

import { useUser } from "@clerk/nextjs";
import { useId, useRef, useState, type FormEvent } from "react";

import type { ClaimDocument, ClaimFlag, FlagResolution } from "@/lib/demo/types";
import { flagResolutionStore } from "@/lib/demo/flag-resolution-store";
import { KindLabel } from "@/components/ui/kind-label";
import { EmptyState } from "@/components/ui/states";
import { formatDateTime } from "@/lib/claims";

import { DetailSection } from "./section";
import { SourceLink } from "./source-link";

const MIN_NOTE = 20;

const GROUPS: { kind: ClaimFlag["kind"]; title: string }[] = [
  { kind: "missing_document", title: "Missing documents" },
  { kind: "billing_anomaly", title: "Billing anomalies" },
];

export function FlagsSection({
  flags,
  documents,
  claimNumber,
}: {
  flags: ClaimFlag[];
  documents: ClaimDocument[];
  claimNumber: string;
}) {
  const { user } = useUser();
  const reviewer =
    user?.fullName || user?.primaryEmailAddress?.emailAddress || "Signed-in reviewer";

  const resolutions = flagResolutionStore
    .getSnapshot()
    .filter((r) => r.claimNumber === claimNumber);
  const resolutionByFlag = new Map<string, FlagResolution>();
  for (const r of resolutions) resolutionByFlag.set(r.id, r);

  const open = flags.filter((f) => !resolutionByFlag.has(f.id) && !f.resolution).length;

  return (
    <DetailSection
      id="flags"
      title="Flags"
      kind="automated"
      aside={flags.length ? `${open} open` : undefined}
      intro="Raised automatically for a reviewer to confirm or dismiss. Automated findings are informational only never proof of fraud, never grounds for an automatic denial."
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
                  {items.map((f) => {
                    const resolution = resolutionByFlag.get(f.id);
                    const resolved = Boolean(resolution || f.resolution);
                    return (
                      <li key={f.id} className="rounded-md border-l-[3px] py-1 pl-3">
                        <div className="flex flex-wrap items-center gap-2.5 mb-1">
                          <p className="font-semibold">{f.title}</p>
                          <KindLabel kind="automated" />
                          {resolved && (
                            <span className="text-xs font-semibold text-muted">
                              {resolution?.action === "resolved" ? "Resolved" : "Information requested"}
                            </span>
                          )}
                        </div>
                        <p className="text-sm">{f.detail}</p>
                        {f.source && (
                          <p className="mt-0.5 text-sm">
                            <span className="text-muted">Source: </span>
                            <SourceLink source={f.source} documents={documents} />
                            <span className="ml-2">
                              <KindLabel kind="evidence" />
                            </span>
                          </p>
                        )}
                        {resolution ? (
                          <FlagResolutionDisplay resolution={resolution} />
                        ) : (
                          <FlagActionForm flag={f} claimNumber={claimNumber} reviewer={reviewer} />
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </DetailSection>
  );
}

function FlagResolutionDisplay({
  resolution,
}: {
  resolution: FlagResolution;
}) {
  return (
    <div className="mt-2 rounded-md bg-ink/5 px-3 py-2 border border-ink/10">
      <div className="flex items-center gap-2.5 mb-1">
        <KindLabel kind="decision" />
        <span className="text-xs font-semibold text-muted">
          {resolution.action === "resolved" ? "Resolved" : "Information requested"}
        </span>
      </div>
      <p className="text-sm text-muted">
        {resolution.reviewer}, <time dateTime={resolution.at}>{formatDateTime(resolution.at)}</time>
      </p>
      <p className="mt-1 text-sm">{resolution.note}</p>
      <p className="mt-1 text-xs text-muted">Saved in this browser only.</p>
    </div>
  );
}

function FlagActionForm({
  flag,
  claimNumber,
  reviewer,
}: {
  flag: ClaimFlag;
  claimNumber: string;
  reviewer: string;
}) {
  const [action, setAction] = useState<"resolved" | "request_info" | null>(null);
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ action?: string; note?: string }>({});
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const confirmationRef = useRef<HTMLParagraphElement>(null);
  const ids = {
    legend: useId(),
    note: useId(),
    hint: useId(),
    actionError: useId(),
    noteError: useId(),
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!action) next.action = "Choose an outcome.";
    if (note.trim().length < MIN_NOTE)
      next.note = `Write at least ${MIN_NOTE} characters explaining your decision.`;
    setErrors(next);
    if (next.action || next.note || !action) {
      document.getElementById(next.action ? `${ids.legend}-first` : ids.note)?.focus();
      return;
    }
    const resolution: FlagResolution = {
      id: flag.id,
      claimNumber,
      action,
      note: note.trim(),
      reviewer,
      at: new Date().toISOString(),
      origin: "local",
    };
    flagResolutionStore.add(resolution);
    setConfirmation(
      action === "resolved"
        ? "Marked resolved. The resolution is in the audit history below."
        : "Information requested. The request is in the audit history below.",
    );
    setAction(null);
    setNote("");
    requestAnimationFrame(() => confirmationRef.current?.focus());
  };

  return (
    <div className="mt-3 space-y-3">
      {confirmation && (
        <p
          ref={confirmationRef}
          tabIndex={-1}
          role="status"
          className="rounded-md bg-status-approved/8 px-3 py-2 text-sm font-semibold text-status-approved"
        >
          {confirmation}
        </p>
      )}
      <form onSubmit={submit} noValidate className="space-y-3">
        <fieldset aria-describedby={errors.action ? ids.actionError : undefined}>
          <legend id={ids.legend} className="text-sm font-semibold">
            Outcome
          </legend>
          <div className="mt-2 space-y-2">
            {(["resolved", "request_info"] as const).map((a, i) => (
              <label
                key={a}
                className={`flex cursor-pointer gap-3 rounded-md px-3 py-2.5 ring-1 ring-inset transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-action ${
                  action === a ? "bg-action/6 ring-action" : "ring-ink/15 hover:ring-ink/35"
                }`}
              >
                <input
                  id={i === 0 ? `${ids.legend}-first` : undefined}
                  type="radio"
                  name={`flag-action-${flag.id}`}
                  value={a}
                  checked={action === a}
                  onChange={() => {
                    setAction(a);
                    setErrors((prev) => ({ ...prev, action: undefined }));
                  }}
                  className="mt-1 accent-action"
                />
                <span>
                  <span className="block font-semibold">
                    {a === "resolved" ? "Mark resolved" : "Request more information"}
                  </span>
                  <span className="block text-sm text-muted">
                    {a === "resolved"
                      ? "Close this flag with a note."
                      : "Ask the provider for more records."}
                  </span>
                </span>
              </label>
            ))}
          </div>
          {errors.action && (
            <p id={ids.actionError} className="mt-2 text-sm font-semibold text-status-denied">
              {errors.action}
            </p>
          )}
        </fieldset>

        <div>
          <label htmlFor={ids.note} className="text-sm font-semibold">
            Note <span className="font-normal text-muted">(required)</span>
          </label>
          <p id={ids.hint} className="text-sm text-muted">
            Recorded in the audit history. Cite the evidence you relied on.
          </p>
          <textarea
            id={ids.note}
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (errors.note && e.target.value.trim().length >= MIN_NOTE)
                setErrors((prev) => ({ ...prev, note: undefined }));
            }}
            rows={3}
            required
            aria-invalid={errors.note ? true : undefined}
            aria-describedby={`${ids.hint}${errors.note ? ` ${ids.noteError}` : ""}`}
            className="mt-2 block w-full rounded-md border-0 px-3 py-2 text-sm ring-1 ring-inset ring-ink/15 focus:ring-2 focus:ring-action focus-visible:outline-none aria-[invalid]:ring-status-denied"
          />
          <p className="mt-1 text-right text-xs text-muted">
            {note.trim().length} / {MIN_NOTE} characters minimum
          </p>
          {errors.note && (
            <p id={ids.noteError} className="text-sm font-semibold text-status-denied">
              {errors.note}
            </p>
          )}
        </div>

        <div>
          <button
            type="submit"
            className="w-full rounded-md bg-action px-4 py-2.5 text-sm font-semibold text-paper hover:bg-action/90"
          >
            {action ? "Save" : "Record outcome"}
          </button>
          <p className="mt-2 text-xs text-muted">
            Demo: resolutions are saved in this browser only. The API doesn&apos;t record them yet.
          </p>
        </div>
      </form>
    </div>
  );
}
