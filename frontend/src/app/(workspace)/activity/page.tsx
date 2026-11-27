import { ActivityFeed } from "@/components/workspace/activity-feed";
import { PageHeader } from "@/components/ui/page-header";

export default function ActivityPage() {
  return (
    <>
      <PageHeader
        title="Activity"
        description="Everything that happened across claims: submissions, automated checks, and reviewer decisions."
      />
      <ActivityFeed />
    </>
  );
}
