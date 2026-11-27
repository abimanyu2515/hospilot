"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { DECISION } from "@/lib/demo/labels";
import type { ActorType, WorkspaceClaim } from "@/lib/demo/types";
import { KindLabel, type InfoKind } from "@/components/ui/kind-label";
import { Panel } from "@/components/ui/page-header";
import { EmptyState, WithClaims } from "@/components/ui/states";

type Filter = "all" | "submissions" | "automated" | "decisions";

const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All activity" },
  { value: "submissions", label: "Submissions" },
  { value: "automated", label: "Automated checks" },
  { value: "decisions", label: "Reviewer actions" },
];

interface Item {
  key: string;
  at: string;
  claimNumber: string;
  actor: { type: ActorType; name: string };
  text: string;
  detail?: string;
  /** True when this event is a reviewer's decision (approve / request info / reject). */
  decision?: boolean;
  serverSaved?: boolean;
}

function filterOf(type: ActorType): Exclude<Filter, "all"> {
  if (type === "automation" || type === "system") return "automated";
  if (type === "reviewer") return "decisions";
  return "submissions";
}

const KIND_OF: Record<Exclude<Filter, "all">, InfoKind | null> = {
  submissions: "evidence",
  automated: "automated",
  decisions: "decision",
};

function collect(claims: WorkspaceClaim[]): Item[] {
  return claims
    .flatMap((c) => {
      const decisionTimes = new Set(c.decisions.map((d) => d.at));
      return [
      ...(c.detail?.timeline ?? []).map((e, i) => ({
        key: `${c.claim_number}-t${i}`,
        at: e.at,
        claimNumber: c.claim_number,
        actor: e.actor,
        text: e.text,
        decision: e.actor.type === "reviewer" && decisionTimes.has(e.at),
      })),
      ...c.decisions
        .filter((d) => d.origin === "local")
        .map((d) => ({
          key: d.id,
          at: d.at,
          claimNumber: c.claim_number,
          actor: { type: "reviewer" as const, name: d.reviewer },
          text: `${DECISION[d.action].past} the claim.`,
          detail: d.rationale,
          serverSaved: true,
          decision: true,
        })),
      ];
    })
    .sort((a, b) => b.at.localeCompare(a.at));
}

function dayLabel(iso: string) {
  return new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

export function ActivityFeed() {
  return <WithClaims loadingLabel="Loading activity">{(claims) => <Feed claims={claims} />}</WithClaims>;
}

function Feed({ claims }: { claims: WorkspaceClaim[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const items = useMemo(() => collect(claims), [claims]);
  const visible = filter === "all" ? items : items.filter((i) => filterOf(i.actor.type) === filter);

  const days: { day: string; items: Item[] }[] = [];
  for (const item of visible) {
    const day = dayLabel(item.at);
    const last = days[days.length - 1];
    if (last?.day === day) last.items.push(item);
    else days.push({ day, items: [item] });
  }

  return (
    <div className="space-y-5">
      <div role="group" aria-label="Filter activity" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}
            className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 ring-inset transition-colors ${
              filter === f.value ? "bg-ink text-paper ring-ink" : "bg-paper ring-ink/15 hover:ring-ink/40"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {days.length === 0 ? (
        <Panel>
          <EmptyState title="No activity to show">
            {filter === "all" ? "Activity appears as claims are submitted and reviewed." : "Nothing of this kind yet. Try All activity."}
          </EmptyState>
        </Panel>
      ) : (
        days.map(({ day, items: dayItems }) => (
          <section key={day} aria-label={day}>
            <h2 className="mb-2 text-sm font-semibold text-muted">{day}</h2>
            <Panel>
              <ol className="divide-y divide-ink/8">
                {dayItems.map((i) => {
                  const kind = KIND_OF[filterOf(i.actor.type)];
                  return (
                    <li key={i.key} className="grid gap-x-4 gap-y-1 px-5 py-3.5 sm:grid-cols-[5rem_1fr_auto]">
                      <time dateTime={i.at} className="text-sm text-muted">
                        {new Date(i.at).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                      </time>
                      <div className="min-w-0">
                        <p>
                          <span className="font-semibold">{i.actor.name}</span> {i.text.charAt(0).toLowerCase() + i.text.slice(1)}
                        </p>
                        {i.detail && <p className="mt-0.5 text-sm text-muted">{i.detail}</p>}
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                          {kind && (
                            <KindLabel kind={kind}>
                              {kind === "evidence"
                                ? "Submission"
                                : kind === "decision" && !i.decision
                                  ? "Reviewer action"
                                  : undefined}
                            </KindLabel>
                          )}
                          <Link href={`/claims/${i.claimNumber}`} className="font-semibold text-action hover:underline">
                            {i.claimNumber}
                          </Link>
                          {i.serverSaved && <span className="text-xs text-muted">Saved to the server</span>}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </Panel>
          </section>
        ))
      )}
    </div>
  );
}
