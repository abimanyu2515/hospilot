// The three kinds of information on a claim, kept visually distinct everywhere
// (design.md "Evidence, findings, decisions"):
//   evidence  – read from a submitted document; drop-out red, like a form field
//   automated – produced by automated checks; dashed outline, never final
//   decision  – made by a human reviewer; solid ink

export type InfoKind = "evidence" | "automated" | "decision";

const STYLES: Record<InfoKind, { label: string; className: string }> = {
  evidence: {
    label: "From documents",
    className: "text-dropout ring-1 ring-inset ring-dropout/40",
  },
  automated: {
    label: "Automated check",
    className: "text-muted outline-dashed outline-1 -outline-offset-1 outline-muted/70",
  },
  decision: {
    label: "Reviewer decision",
    className: "bg-ink text-paper",
  },
};

export function KindLabel({ kind, children }: { kind: InfoKind; children?: string }) {
  const s = STYLES[kind];
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[0.7rem] font-bold ${s.className}`}
    >
      {children ?? s.label}
    </span>
  );
}
