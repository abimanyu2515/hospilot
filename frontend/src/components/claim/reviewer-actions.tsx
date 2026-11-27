"use client";

import { useUser } from "@clerk/nextjs";
import { useId, useRef, useState, type FormEvent } from "react";

import { ApiError } from "@/lib/api";
import { STATUS, formatDateTime } from "@/lib/claims";
import { DECISION } from "@/lib/demo/labels";
import type { DecisionAction, FlagResolution, ReviewerDecision, WorkspaceClaim } from "@/lib/demo/types";
import { KindLabel } from "@/components/ui/kind-label";
import { Panel } from "@/components/ui/page-header";
import { useClaims } from "@/components/workspace/claims-provider";

const MIN_RATIONALE = 20;
const ACTIONS: DecisionAction[] = ["approve", "request_info", "reject"];

export function ReviewerActions({ claim }: { claim: WorkspaceClaim }) {
  const { recordDecision } = useClaims();
  const { user } = useUser();
  const [action, setAction] = useState<DecisionAction | null>(null);
  const [rationale, setRationale] = useState("");
  const [errors, setErrors] = useState<{ action?: string; rationale?: string }>({});
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const confirmationRef = useRef<HTMLParagraphElement>(null);
  const ids = { legend: useId(), actionError: useId(), rationale: useId(), hint: useId(), rationaleError: useId() };

  const closed = claim.effectiveStatus === "approved" || claim.effectiveStatus === "denied";
  const reviewer =
    user?.fullName || user?.primaryEmailAddress?.emailAddress || "Signed-in reviewer";

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!action) next.action = "Choose a decision.";
    if (rationale.trim().length < MIN_RATIONALE)
      next.rationale = `Write at least ${MIN_RATIONALE} characters explaining the decision.`;
    setErrors(next);
    setError(null);
    if (next.action || next.rationale || !action) {
      // Move focus to the first problem so keyboard and screen reader users find it.
      document.getElementById(next.action ? `${ids.legend}-first` : ids.rationale)?.focus();
      return;
    }
    try {
      await recordDecision({
        claimNumber: claim.claim_number,
        action,
        rationale: rationale.trim(),
        reviewer,
      });
      setConfirmation(`${DECISION[action].past}. The decision is in the audit history below.`);
      setAction(null);
      setRationale("");
      requestAnimationFrame(() => confirmationRef.current?.focus());
    } catch (err) {
      const message =
        err instanceof ApiError ? err.message : "Couldn't save the decision. Try again.";
      setError(message);
      document.getElementById(ids.rationale)?.focus();
    }
  };

  return (
    <section aria-labelledby="actions-heading">
      <Panel>
        <div className="border-b border-ink/8 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <h2 id="actions-heading" className="text-lg font-semibold">
              Reviewer decision
            </h2>
            <KindLabel kind="decision">Human decision</KindLabel>
          </div>
          <p className="mt-1 text-sm text-muted">
            Automated checks inform this decision. Only a reviewer makes it.
          </p>
        </div>

        <div className="px-5 py-5">
          {confirmation && (
            <p
              ref={confirmationRef}
              tabIndex={-1}
              role="status"
              className="mb-4 rounded-md bg-status-approved/8 px-3 py-2 text-sm font-semibold text-status-approved"
            >
              {confirmation}
            </p>
          )}
          {error && (
            <p
              className="mb-4 rounded-md bg-status-denied/8 px-3 py-2 text-sm font-semibold text-status-denied"
              role="alert"
            >
              {error}
            </p>
          )}

          {closed ? (
            <p className="text-sm">
              This claim is <span className="font-semibold">{STATUS[claim.effectiveStatus].label.toLowerCase()}</span>.
              No decision is open. The reasons are in the audit history.
            </p>
          ) : (
            <form onSubmit={submit} noValidate className="space-y-5">
              <fieldset aria-describedby={errors.action ? ids.actionError : undefined}>
                <legend id={ids.legend} className="text-sm font-semibold">
                  Decision
                </legend>
                <div className="mt-2 space-y-2">
                  {ACTIONS.map((a, i) => (
                    <label
                      key={a}
                      className={`flex cursor-pointer gap-3 rounded-md px-3 py-2.5 ring-1 ring-inset transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-action ${
                        action === a ? "bg-action/6 ring-action" : "ring-ink/15 hover:ring-ink/35"
                      }`}
                    >
                      <input
                        id={i === 0 ? `${ids.legend}-first` : undefined}
                        type="radio"
                        name={`decision-${claim.claim_number}`}
                        value={a}
                        checked={action === a}
                        onChange={() => {
                          setAction(a);
                          setErrors((prev) => ({ ...prev, action: undefined }));
                        }}
                        className="mt-1 accent-action"
                      />
                      <span>
                        <span className="block font-semibold">{DECISION[a].button}</span>
                        <span className="block text-sm text-muted">{DECISION[a].help}</span>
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
                <label htmlFor={ids.rationale} className="text-sm font-semibold">
                  Rationale <span className="font-normal text-muted">(required)</span>
                </label>
                <p id={ids.hint} className="text-sm text-muted">
                  Recorded in the audit history. Cite the evidence or clause you relied on.
                </p>
                <textarea
                  id={ids.rationale}
                  value={rationale}
                  onChange={(e) => {
                    setRationale(e.target.value);
                    if (errors.rationale && e.target.value.trim().length >= MIN_RATIONALE)
                      setErrors((prev) => ({ ...prev, rationale: undefined }));
                  }}
                  rows={4}
                  required
                  aria-invalid={errors.rationale ? true : undefined}
                  aria-describedby={`${ids.hint}${errors.rationale ? ` ${ids.rationaleError}` : ""}`}
                  className="mt-2 block w-full rounded-md border-0 px-3 py-2 text-sm ring-1 ring-inset ring-ink/15 focus:ring-2 focus:ring-action focus-visible:outline-none aria-[invalid]:ring-status-denied"
                />
                <p className="mt-1 text-right text-xs text-muted">
                  {rationale.trim().length} / {MIN_RATIONALE} characters minimum
                </p>
                {errors.rationale && (
                  <p id={ids.rationaleError} className="text-sm font-semibold text-status-denied">
                    {errors.rationale}
                  </p>
                )}
              </div>

              <div>
                <button
                  type="submit"
                  className="w-full rounded-md bg-action px-4 py-2.5 text-sm font-semibold text-paper hover:bg-action/90"
                >
                  {action ? `${DECISION[action].button}` : "Record decision"}
                </button>
                <p className="mt-2 text-xs text-muted">
                  Saved to the server and attributed to your signed in reviewer account.
                </p>
              </div>
            </form>
          )}
        </div>
      </Panel>
    </section>
  );
}

export function AuditHistory({
  decisions,
  flagResolutions,
}: {
  decisions: ReviewerDecision[];
  flagResolutions: FlagResolution[];
}) {
  const all: Array<
    | ({ kind: "decision" } & ReviewerDecision)
    | ({ kind: "flag" } & FlagResolution)
  > = [
    ...decisions.map((d) => ({ ...d, kind: "decision" as const })),
    ...flagResolutions.map((r) => ({ ...r, kind: "flag" as const })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <section aria-labelledby="audit-heading">
      <Panel>
        <div className="flex items-baseline justify-between border-b border-ink/8 px-5 py-4">
          <h2 id="audit-heading" className="text-lg font-semibold">
            Audit history
          </h2>
          <span className="text-sm text-muted">
            {all.length} entries
          </span>
        </div>
        {all.length === 0 ? (
          <p className="px-5 py-5 text-sm text-muted">No reviewer decisions yet.</p>
        ) : (
          <ol className="divide-y divide-ink/8">
            {all.map((e) => {
              if (e.kind === "flag") {
                const past = e.action === "resolved" ? "Resolved" : "Requested information";
                return (
                  <li key={e.id} className="border-l-[3px] border-ink px-5 py-4">
                    <div className="flex items-center gap-2.5 mb-1">
                      <span className="font-semibold">{past} a flag.</span>
                      <KindLabel kind="decision" />
                    </div>
                    <p className="text-sm text-muted">
                      {e.reviewer}, <time dateTime={e.at}>{formatDateTime(e.at)}</time>
                    </p>
                    <p className="mt-2 text-sm">{e.note}</p>
                    <p className="mt-1 text-xs text-muted">Saved in this browser only.</p>
                  </li>
                );
              }
              return (
                <li key={e.id} className="border-l-[3px] border-ink px-5 py-4">
                  <div className="flex items-center gap-2.5 mb-1">
                    <span className="font-semibold">{DECISION[e.action].past}</span>
                    <KindLabel kind="decision" />
                  </div>
                  <p className="text-sm text-muted">
                    {e.reviewer}, <time dateTime={e.at}>{formatDateTime(e.at)}</time>
                  </p>
                  <p className="mt-2 text-sm">{e.rationale}</p>
                  {e.origin === "local" && (
                    <p className="mt-1 text-xs text-muted">Saved to the server.</p>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </Panel>
    </section>
  );
}
