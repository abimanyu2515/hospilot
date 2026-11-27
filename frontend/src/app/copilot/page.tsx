import { Suspense } from "react";
import type { Metadata } from "next";

import { TopNav, TopNavFallback } from "@/components/shell/top-nav";
import { ClaimsProvider } from "@/components/workspace/claims-provider";
import { CopilotWorkspace } from "@/components/workspace/copilot-workspace";

export const metadata: Metadata = {
  title: "AI copilot | ClearClaim",
};

function CopilotLoading() {
  return (
    <div className="grid min-h-0 flex-1 place-items-center bg-paper">
      <p role="status" className="text-sm text-muted">
        Loading the AI copilot…
      </p>
    </div>
  );
}

export default function CopilotPage() {
  return (
    <ClaimsProvider>
      <div className="flex h-dvh flex-col overflow-hidden bg-paper">
        <Suspense fallback={<TopNavFallback />}>
          <TopNav />
        </Suspense>
        <Suspense fallback={<CopilotLoading />}>
          <CopilotWorkspace />
        </Suspense>
      </div>
    </ClaimsProvider>
  );
}
