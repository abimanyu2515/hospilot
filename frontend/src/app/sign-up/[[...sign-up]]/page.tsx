import { SignUp } from "@clerk/nextjs";
import { Suspense } from "react";

import { AuthFrame } from "@/components/auth-frame";

export default function SignUpPage() {
  return (
    <AuthFrame intro="Create a reviewer account for the demo.">
      <Suspense>
        <SignUp />
      </Suspense>
    </AuthFrame>
  );
}
