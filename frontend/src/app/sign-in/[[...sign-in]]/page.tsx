import { SignIn } from "@clerk/nextjs";
import { Suspense } from "react";

import { AuthFrame } from "@/components/auth-frame";

export default function SignInPage() {
  return (
    <AuthFrame intro="Sign in to review claims.">
      <Suspense>
        <SignIn />
      </Suspense>
    </AuthFrame>
  );
}
