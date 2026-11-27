import { Suspense } from "react";

import { ClaimDetailView } from "@/components/claim/claim-detail-view";
import { LoadingBlock } from "@/components/ui/states";

export default function ClaimDetailPage() {
  return (
    // The claim number is a runtime param; the view reads it with useParams.
    <Suspense fallback={<LoadingBlock label="Loading claim" rows={4} />}>
      <ClaimDetailView />
    </Suspense>
  );
}
