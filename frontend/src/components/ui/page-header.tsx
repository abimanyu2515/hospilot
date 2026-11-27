import type { ReactNode } from "react";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        <h1 className="font-display text-[2.2rem] leading-[1.05] font-semibold tracking-tight [font-stretch:90%] sm:text-[2.6rem]">
          {title}
        </h1>
        {description && <p className="mt-2 text-lg text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Panel({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`rounded-lg bg-paper ring-1 ring-ink/8 ${className}`}>{children}</div>;
}

/** Heading row inside a Panel. */
export function PanelHeader({
  id,
  title,
  aside,
}: {
  id?: string;
  title: ReactNode;
  aside?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink/8 px-5 py-3.5">
      <h2 id={id} className="font-semibold">
        {title}
      </h2>
      {aside && <div className="text-sm text-muted">{aside}</div>}
    </div>
  );
}
