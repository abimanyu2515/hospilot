import { Suspense } from "react";

import { ClaimsList } from "@/components/workspace/claims-list";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingBlock } from "@/components/ui/states";

export default function ClaimsPage() {
  return (
    <>
      <PageHeader
        title="Claims"
        description="Search and filter every claim. Open one to review its documents, checks, and history."
      />
      {/* ClaimsList keeps its filters in the URL (useSearchParams needs Suspense). */}
      <Suspense fallback={<LoadingBlock label="Loading claims" />}>
        <ClaimsList />
      </Suspense>
    </>
  );
}
