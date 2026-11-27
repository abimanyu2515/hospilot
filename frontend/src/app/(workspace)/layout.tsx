import { Suspense, type ReactNode } from "react";

import { TopNav, TopNavFallback } from "@/components/shell/top-nav";
import { ClaimsProvider } from "@/components/workspace/claims-provider";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return (
    <ClaimsProvider>
      {/* TopNav reads the pathname, which is unknown at build time on /claims/[id]. */}
      <Suspense fallback={<TopNavFallback />}>
        <TopNav />
      </Suspense>
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-8 focus:outline-none sm:px-6 sm:py-10"
      >
        {children}
      </main>
      <footer className="mx-auto w-full max-w-[1200px] px-4 py-6 text-sm text-muted sm:px-6">
        Demo workspace. Every claim, person, and plan shown is synthetic. Automated checks
        help reviewers; they are never coverage decisions.
      </footer>
    </ClaimsProvider>
  );
}
