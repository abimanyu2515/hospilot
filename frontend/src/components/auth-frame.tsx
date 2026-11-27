import type { ReactNode } from "react";

/** Shared shell for the sign-in and sign-up pages. */
export function AuthFrame({ intro, children }: { intro: string; children: ReactNode }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-12">
      <div className="text-center">
        <p className="font-display text-3xl font-bold tracking-tight [font-stretch:88%]">
          ClearClaim
        </p>
        <p className="mt-1 text-muted">{intro}</p>
      </div>
      {children}
      <p className="max-w-sm text-center text-sm text-muted">
        Demo only. Every claim record is synthetic.
      </p>
    </main>
  );
}
