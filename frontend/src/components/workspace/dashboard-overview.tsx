"use client";

import Link from "next/link";

import type { ClaimStatus } from "@/lib/api";
import { STATUS, STATUS_ORDER, formatMoney, formatShortDate } from "@/lib/claims";
import type { WorkspaceClaim } from "@/lib/demo/types";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState, WithClaims } from "@/components/ui/states";
import { Panel, PanelHeader } from "@/components/ui/page-header";

const BAR_COLOR: Record<ClaimStatus, string> = {
  received: "bg-status-received",
  in_review: "bg-status-review",
  needs_info: "bg-status-info",
  approved: "bg-status-approved",
  denied: "bg-status-denied",
};

const OPEN: ClaimStatus[] = ["received", "in_review", "needs_info"];

export function DashboardOverview() {
  return (
    <WithClaims loadingLabel="Loading dashboard">
      {(claims) =>
        claims.length === 0 ? (
          <Panel>
            <EmptyState
              title="No claims yet"
              action={{ href: "/upload", label: "Upload claim documents" }}
            >
              Claims appear here as soon as they are received.
            </EmptyState>
          </Panel>
        ) : (
          <div className="space-y-6">
            <StatusOverview claims={claims} />
            <div className="grid items-start gap-6 lg:grid-cols-12">
              <RecentClaims claims={claims} />
              <OpenFlags claims={claims} />
            </div>
          </div>
        )
      }
    </WithClaims>
  );
}

function StatusOverview({ claims }: { claims: WorkspaceClaim[] }) {
  const counts = Object.fromEntries(STATUS_ORDER.map((s) => [s, 0])) as Record<ClaimStatus, number>;
  for (const c of claims) counts[c.effectiveStatus] += 1;
  const open = OPEN.reduce((n, s) => n + counts[s], 0);
  const openValue = claims
    .filter((c) => OPEN.includes(c.effectiveStatus))
    .reduce((sum, c) => sum + Number(c.billed_amount), 0);

  return (
    <Panel>
      <section aria-labelledby="overview-heading" className="p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="overview-heading" className="font-semibold">
            Claim overview
          </h2>
          <p className="text-sm text-muted">
            {open} open of {claims.length}, {formatMoney(String(openValue), "USD")} billed on open
            claims
          </p>
        </div>

        {/* Proportional bar; the legend below carries the same numbers as text. */}
        <div aria-hidden className="mt-4 flex h-3 overflow-hidden rounded-full bg-ink/5">
          {STATUS_ORDER.map((s) =>
            counts[s] ? (
              <div
                key={s}
                className={`${BAR_COLOR[s]} border-r-2 border-paper last:border-r-0`}
                style={{ width: `${(counts[s] / claims.length) * 100}%` }}
              />
            ) : null,
          )}
        </div>

        <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {STATUS_ORDER.map((s) => (
            <li key={s}>
              <Link
                href={`/claims?status=${s}`}
                className="flex items-center gap-2.5 rounded-md px-2 py-2 hover:bg-ink/4"
              >
                <span aria-hidden className={`size-2.5 rounded-full ${BAR_COLOR[s]}`} />
                <span className="font-display text-2xl leading-none font-semibold">{counts[s]}</span>
                <span className="text-sm text-muted">{STATUS[s].label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </Panel>
  );
}

function RecentClaims({ claims }: { claims: WorkspaceClaim[] }) {
  const recent = [...claims]
    .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))
    .slice(0, 5);
  return (
    <section aria-labelledby="recent-heading" className="lg:col-span-7">
      <Panel>
        <PanelHeader
          id="recent-heading"
          title="Recently updated"
          aside={
            <Link href="/claims" className="font-semibold text-action hover:underline">
              All claims
            </Link>
          }
        />
        <ul className="divide-y divide-ink/8">
          {recent.map((c) => (
            <li key={c.claim_number}>
              <Link
                href={`/claims/${c.claim_number}`}
                className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-ink/3"
              >
                <span className="font-display text-lg font-semibold tracking-tight">
                  {c.claim_number}
                </span>
                <span className="justify-self-end">
                  <StatusBadge status={c.effectiveStatus} />
                </span>
                <span className="truncate text-sm">{c.provider_name}</span>
                <span className="justify-self-end text-sm text-muted">
                  {c.updatedAt ? `Updated ${formatShortDate(c.updatedAt)}` : ""}
                </span>
                <span className="col-span-2 text-sm text-muted">Next: {c.pendingAction}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </section>
  );
}

function OpenFlags({ claims }: { claims: WorkspaceClaim[] }) {
  const flags = claims.flatMap((c) =>
    OPEN.includes(c.effectiveStatus)
      ? (c.detail?.flags ?? [])
          .filter((f) => !f.resolution)
          .map((f) => ({ ...f, claimNumber: c.claim_number }))
      : [],
  );
  return (
    <section aria-labelledby="flags-heading" className="lg:col-span-5">
      <Panel>
        <PanelHeader id="flags-heading" title="Open flags" aside={`${flags.length} on open claims`} />
        {flags.length === 0 ? (
          <EmptyState title="No open flags">
            Missing documents and billing anomalies on open claims will show here.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-ink/8">
            {flags.map((f) => (
              <li key={`${f.claimNumber}-${f.id}`}>
                <Link href={`/claims/${f.claimNumber}#flags`} className="block px-5 py-3.5 hover:bg-ink/3">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-sm font-semibold">{f.title}</span>
                    <span className="shrink-0 text-sm text-muted">{f.claimNumber}</span>
                  </span>
                  <span className="mt-0.5 block text-sm text-muted">
                    {f.kind === "missing_document" ? "Missing document" : "Billing anomaly"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </section>
  );
}
