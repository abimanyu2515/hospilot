import { Suspense } from "react";

import { UploadForm } from "@/components/workspace/upload-form";
import { PageHeader } from "@/components/ui/page-header";
import { LoadingBlock } from "@/components/ui/states";

export default function UploadPage() {
  return (
    <>
      <PageHeader
        title="Upload documents"
        description="Add bills, discharge summaries, prescriptions, or policies to a claim."
      />
      {/* UploadForm reads ?claim= to preselect a claim (useSearchParams needs Suspense). */}
      <Suspense fallback={<LoadingBlock label="Loading upload form" rows={2} />}>
        <UploadForm />
      </Suspense>
    </>
  );
}
