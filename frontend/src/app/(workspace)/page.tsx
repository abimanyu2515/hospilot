import Link from "next/link";

import { DashboardOverview } from "@/components/workspace/dashboard-overview";
import { PageHeader } from "@/components/ui/page-header";

export default function DashboardPage() {
  return (
    <>
      <PageHeader
        title="Dashboard"
        description="Where every claim stands, and what needs a reviewer next."
        actions={
          <Link
            href="/upload"
            className="rounded-md bg-action px-4 py-2.5 text-sm font-semibold text-paper hover:bg-action/90"
          >
            Upload claim documents
          </Link>
        }
      />
      <DashboardOverview />
    </>
  );
}
