import { UserProfile } from "@clerk/nextjs";
import { Suspense } from "react";

import { PageHeader } from "@/components/ui/page-header";
import { LoadingBlock } from "@/components/ui/states";

export default function ProfilePage() {
  return (
    <>
      <PageHeader title="Profile" description="Your name, email, password, and signed-in devices." />
      {/* Clerk's catch-all account pages read the URL; Suspense is required with cache components. */}
      <Suspense fallback={<LoadingBlock label="Loading profile" rows={2} />}>
        <UserProfile path="/profile" />
      </Suspense>
    </>
  );
}
