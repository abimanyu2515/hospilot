import { formatDateTime } from "@/lib/claims";
import { ACTOR_LABEL, DECISION } from "@/lib/demo/labels";
import type { ActorType, ReviewerDecision, TimelineEvent } from "@/lib/demo/types";

import { DetailSection } from "./section";

// Dots match the three kinds of information: automated = dashed, reviewer = solid ink.
const DOT: Record<ActorType, string> = {
  system: "bg-paper ring-2 ring-muted/50",
  provider: "bg-paper ring-2 ring-dropout/60",
  member: "bg-paper ring-2 ring-dropout/60",
  automation: "bg-paper outline-dashed outline-2 outline-muted",
  reviewer: "bg-ink ring-2 ring-ink",
};

export function TimelineSection({
  events,
  reviewerDecisions,
}: {
  events: TimelineEvent[];
  /** Reviewer decisions saved by the API, shown alongside the seeded history. */
  reviewerDecisions: ReviewerDecision[];
}) {
  const all: (TimelineEvent & { reviewerAction?: boolean })[] = [
    ...events,
    ...reviewerDecisions.map((d) => ({
      at: d.at,
      actor: { type: "reviewer" as const, name: d.reviewer },
      text: `${DECISION[d.action].past} the claim.`,
      reviewerAction: true,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));

  return (
    <DetailSection id="timeline" title="Timeline" aside={`${all.length} events`}>
      <ol className="px-5 py-4">
        {all.map((e, i) => (
          <li key={`${e.at}-${i}`} className="relative grid grid-cols-[1.25rem_1fr] gap-3 pb-5 last:pb-0">
            {i < all.length - 1 && (
              <span aria-hidden className="absolute top-4 bottom-0 left-[0.55rem] w-px bg-ink/12" />
            )}
            <span aria-hidden className={`relative mt-1 size-3 rounded-full ${DOT[e.actor.type]}`} />
            <div>
              <p className="text-sm">
                <span className="font-semibold">{e.actor.name}</span>{" "}
                <span className="text-muted">({ACTOR_LABEL[e.actor.type]})</span>
              </p>
              <p>{e.text}</p>
              <p className="text-xs text-muted">
                <time dateTime={e.at}>{formatDateTime(e.at)}</time>
                {e.reviewerAction && " (saved to the server)"}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </DetailSection>
  );
}
