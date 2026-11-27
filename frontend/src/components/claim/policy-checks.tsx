"use client";

import { useAuth } from "@clerk/nextjs";
import { useId, useState } from "react";

import {
  ApiError,
  type CheckOutcome,
  type CoverageCheck,
  type EvidenceCandidate,
  type EvidenceFact,
  type EvidenceStatus,
} from "@/lib/api";
import { formatDate, formatDateTime, formatMoney } from "@/lib/claims";
import { confidenceBand } from "@/lib/demo/labels";
import { useCoverageChecks } from "@/lib/use-coverage-checks";
import { KindLabel } from "@/components/ui/kind-label";

import { DetailSection } from "./section";

type Checks = ReturnType<typeof useCoverageChecks>;

// Outcome wording describes what the check found, never whether the claim is covered.
const OUTCOME: Record<CheckOutcome, { label: string; className: string; icon: string }> = {
  consistent: { label: "No issue found", className: "text-status-approved", icon: "M5 10.5 8.5 14 15 6.5" },
  potential_issue: { label: "Possible issue", className: "text-status-denied", icon: "M10 5.5v5.5M10 14.2v.3" },
  needs_information: { label: "Information missing", className: "text-status-info", icon: "M7.6 7.4a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6M10 14.4v.2" },
  conflict: { label: "Sources disagree", className: "text-status-info", icon: "M5 7h10M5 13h10M12 4.5 15 7l-3 2.5M8 10.5 5 13l3 2.5" },
  not_applicable: { label: "Doesn't apply", className: "text-muted", icon: "M6 10h8" },
};

const EVIDENCE_STATUS: Record<EvidenceStatus, string> = {
  confirmed: "Confirmed",
  unconfirmed: "Only on the claim form",
  uncertain: "Uncertain",
  conflict: "Sources disagree",
  missing: "Missing",
};

const NETWORK: Record<string, string> = { in_network: "In network", out_of_network: "Out of network" };

function displayValue(key: string, value: string) {
  if (key === "service_date" || key === "coverage_start") return formatDate(value);
  if (key === "billed_total") return formatMoney(value, "USD");
  if (key === "network_status") return NETWORK[value] ?? value;
  return value;
}

const ORDER: Record<CoverageCheck["routing"], number> = { needs_review: 0, reviewed: 1, none: 2 };

export function CoverageChecks({ claimNumber, revision }: { claimNumber: string; revision: string }) {
  const checks = useCoverageChecks(claimNumber, revision);
  const { state } = checks;
  const data = state.kind === "ready" ? state.data : null;
  const applicable = (data?.checks ?? [])
    .filter((c) => c.outcome !== "not_applicable")
    .sort((a, b) => ORDER[a.routing] - ORDER[b.routing]);
  const notApplicable = (data?.checks ?? []).filter((c) => c.outcome === "not_applicable");

  return (
    <DetailSection
      id="checks"
      title="Policy checks"
      kind="automated"
      aside={
        data
          ? data.needs_review
            ? `${data.needs_review} ${data.needs_review === 1 ? "needs" : "need"} a reviewer`
            : "Nothing waiting for a reviewer"
          : undefined
      }
      intro={
        <>
          Automated checks of this claim against {data ? `plan ${data.policy.number}` : "the plan"}&apos;s
          configured rules, with the exact clause and the evidence each one used. They show what the
          rules say about the evidence. They don&apos;t decide coverage.
        </>
      }
    >
      {state.kind === "loading" && (
        <p role="status" className="px-5 py-4 text-sm text-muted">
          Loading policy checks…
        </p>
      )}
      {state.kind === "error" && (
        <div role="alert" className="bg-status-denied/6 px-5 py-4 text-sm">
          <span className="font-semibold">Policy checks didn&apos;t load.</span> {state.message}{" "}
          <button type="button" onClick={checks.retry} className="font-semibold text-action hover:underline">
            Try again
          </button>
        </div>
      )}
      {data && (
        <>
          {(data.pending_documents > 0 || data.notes.length > 0) && (
            <ul className="space-y-1 border-b border-ink/8 bg-status-info/6 px-5 py-3 text-sm" aria-live="polite">
              {data.pending_documents > 0 && (
                <li>
                  {data.pending_documents} uploaded{" "}
                  {data.pending_documents === 1 ? "document is" : "documents are"} still being read. The
                  checks update when reading finishes.
                </li>
              )}
              {data.notes.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          )}
          <ul className="divide-y divide-ink/8">
            {applicable.map((c) => (
              <CheckItem key={c.rule_id} check={c} checks={checks} />
            ))}
          </ul>
          {notApplicable.length > 0 && (
            <details className="border-t border-ink/8 px-5 py-3 text-sm">
              <summary className="cursor-pointer font-semibold text-action">
                {notApplicable.length} {notApplicable.length === 1 ? "check doesn't" : "checks don't"} apply to
                this claim
              </summary>
              <ul className="mt-2 space-y-2">
                {notApplicable.map((c) => (
                  <li key={c.rule_id}>
                    <span className="font-semibold">{c.title}.</span> {c.explanation}{" "}
                    <span className="text-muted">
                      Section {c.clause.section}, page {c.clause.page}.
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
    </DetailSection>
  );
}

function OutcomeLabel({ outcome }: { outcome: CheckOutcome }) {
  const o = OUTCOME[outcome];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-semibold ${o.className}`}>
      <svg viewBox="0 0 20 20" aria-hidden className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
        <path d={o.icon} />
      </svg>
      {o.label}
    </span>
  );
}

function CheckItem({ check: c, checks }: { check: CoverageCheck; checks: Checks }) {
  const headingId = useId();
  return (
    <li id={`check-${c.rule_id}`} className="scroll-mt-24 px-5 py-4">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <h3 id={headingId} className="font-semibold">
          {c.title}
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {c.routing === "needs_review" && (
            <span className="rounded bg-status-info/10 px-1.5 py-0.5 text-xs font-semibold text-status-info">
              Needs a reviewer
            </span>
          )}
          <OutcomeLabel outcome={c.outcome} />
        </div>
      </div>
      <p className="mt-1 max-w-prose text-sm">{c.explanation}</p>

      <figure className="mt-3 border-l-2 border-ink/25 pl-3">
        <blockquote className="text-sm italic">“{c.clause.quote}”</blockquote>
        <figcaption className="mt-1 text-xs text-muted">
          Section {c.clause.section}, {c.clause.title}, page {c.clause.page} of the plan
        </figcaption>
      </figure>

      {c.uncertainty.length > 0 && (
        <div className="mt-3 text-sm">
          <p className="font-semibold">What&apos;s uncertain</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {c.uncertainty.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        </div>
      )}

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-action">
          Evidence used ({c.evidence.length})
        </summary>
        <dl className="mt-2 divide-y divide-ink/8 rounded-md ring-1 ring-ink/10">
          {c.evidence.map((f) => (
            <FactRow key={f.key} fact={f} />
          ))}
        </dl>
      </details>

      {(c.needs_review || c.review) && <ReviewBlock check={c} checks={checks} />}
    </li>
  );
}

function FactRow({ fact: f }: { fact: EvidenceFact }) {
  const flagged = f.status !== "confirmed";
  return (
    <div className="grid gap-x-4 gap-y-1 px-3 py-2.5 sm:grid-cols-[10rem_minmax(0,1fr)]">
      <dt>
        <span className="text-muted">{f.label}</span>
        <span className={`mt-0.5 block text-xs font-semibold ${flagged ? "text-status-info" : "text-status-approved"}`}>
          {EVIDENCE_STATUS[f.status]}
        </span>
      </dt>
      <dd className="min-w-0">
        {f.candidates.length === 0 ? (
          <p className="text-muted">Nothing found</p>
        ) : (
          <ul className="space-y-1.5">
            {f.candidates.map((c, i) => (
              <CandidateRow key={`${c.source}-${c.field_id ?? i}`} factKey={f.key} candidate={c} />
            ))}
          </ul>
        )}
        {f.note && <p className="mt-1 max-w-prose">{f.note}</p>}
      </dd>
    </div>
  );
}

function CandidateRow({ factKey, candidate: c }: { factKey: string; candidate: EvidenceCandidate }) {
  const value = <span className="font-semibold break-words">{displayValue(factKey, c.value)}</span>;
  if (c.source !== "document") {
    return (
      <li className="flex flex-wrap items-baseline gap-x-2">
        {value}
        <span className="text-muted">{c.source === "claim_form" ? "Claim form, as filed" : "Plan records"}</span>
      </li>
    );
  }
  const band = c.confidence !== null ? confidenceBand(c.confidence) : null;
  return (
    <li>
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {value}
        <KindLabel kind="evidence" />
        <a
          href={`#extract-${c.document_id}`}
          className="text-dropout underline decoration-dropout/40 underline-offset-2 hover:decoration-dropout"
        >
          {c.filename}
          {c.page ? `, p. ${c.page}` : ""}
        </a>
        {c.review === "corrected" ? (
          <KindLabel kind="decision">Corrected by a reviewer</KindLabel>
        ) : c.review === "confirmed" ? (
          <KindLabel kind="decision">Confirmed by a reviewer</KindLabel>
        ) : (
          band && (
            <span className="text-muted">
              {band.label} confidence, {Math.round((c.confidence ?? 0) * 100)}%
            </span>
          )
        )}
      </div>
      {c.snippet && (
        <blockquote className="mt-0.5 border-l-2 border-dropout/40 pl-2 text-ink/85">{c.snippet}</blockquote>
      )}
      {c.uncertain && c.reason && <p className="mt-0.5 text-status-info">{c.reason}</p>}
    </li>
  );
}

function ReviewBlock({ check: c, checks }: { check: CoverageCheck; checks: Checks }) {
  const { userId } = useAuth();
  const noteId = useId();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<void>, fallback: string) => {
    setSaving(true);
    setError(null);
    try {
      await action();
      setOpen(false);
      setNote("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : fallback);
    } finally {
      setSaving(false);
    }
  };

  const r = c.review;
  const who = r && r.reviewed_by === userId ? "you" : "a teammate";

  return (
    <div className="mt-3 rounded-md bg-ink/3 px-3 py-2.5 text-sm">
      {r && (
        <div>
          <p className="flex flex-wrap items-center gap-2">
            <KindLabel kind="decision">{`Reviewed by ${who}`}</KindLabel>
            <span className="text-muted">{formatDateTime(r.reviewed_at)}</span>
          </p>
          <p className="mt-1">{r.note}</p>
          {r.stale && (
            <p className="mt-1 font-semibold text-status-info">
              The evidence changed after this review. Review it again.
            </p>
          )}
        </div>
      )}

      {!open ? (
        <div className={`flex flex-wrap gap-x-4 gap-y-1 ${r ? "mt-2" : ""}`}>
          {(!r || r.stale) && c.needs_review && (
            <button
              type="button"
              onClick={() => setOpen(true)}
              disabled={saving}
              className="font-semibold text-action hover:underline disabled:opacity-60"
            >
              {r ? "Review again" : "Mark as reviewed"}
            </button>
          )}
          {r && (
            <button
              type="button"
              onClick={() => void run(() => checks.clearReview(c.rule_id), "The review couldn't be removed. Try again.")}
              disabled={saving}
              aria-label={`Undo review of ${c.title}`}
              className="font-semibold text-action hover:underline disabled:opacity-60"
            >
              Undo review
            </button>
          )}
          {!r && (
            <span className="text-muted">A reviewer looks at this check before making the claim decision.</span>
          )}
        </div>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            void run(() => checks.review(c.rule_id, note), "The review couldn't be saved. Try again.");
          }}
        >
          <label htmlFor={noteId} className="block font-semibold">
            What did you check?
          </label>
          <textarea
            id={noteId}
            value={note}
            onChange={(ev) => setNote(ev.target.value)}
            maxLength={500}
            rows={2}
            required
            autoFocus
            className="w-full rounded-md border border-ink/20 bg-paper px-2.5 py-1.5"
          />
          <p className="text-xs text-muted">
            This records that you looked at the check. It doesn&apos;t change the result or decide the claim.
          </p>
          <div className="flex gap-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-md bg-action px-3 py-1.5 font-semibold text-paper hover:bg-action/90 disabled:opacity-60"
            >
              {saving ? "Saving…" : "Save review"}
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              disabled={saving}
              className="font-semibold text-action hover:underline disabled:opacity-60"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-1 font-semibold text-status-denied">
          {error}
        </p>
      )}
    </div>
  );
}
