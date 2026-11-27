import type { ReactNode } from "react";

import { KindLabel, type InfoKind } from "@/components/ui/kind-label";
import { Panel } from "@/components/ui/page-header";

/** A titled block on the claim details page, tagged with the kind of information it holds. */
export function DetailSection({
  id,
  title,
  kind,
  intro,
  aside,
  children,
}: {
  id: string;
  title: string;
  kind?: InfoKind;
  intro?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-24">
      <Panel>
        <div className="border-b border-ink/8 px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 id={`${id}-heading`} className="text-lg font-semibold">
                {title}
              </h2>
              {kind && <KindLabel kind={kind} />}
            </div>
            {aside && <div className="text-sm text-muted">{aside}</div>}
          </div>
          {intro && <p className="mt-1 max-w-prose text-sm text-muted">{intro}</p>}
        </div>
        {children}
      </Panel>
    </section>
  );
}
