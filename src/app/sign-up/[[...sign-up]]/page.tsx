import { Suspense } from "react";
import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return (
    <main className="flex flex-1 justify-center px-4 py-12">
      <Suspense>
        <SignUp />
      </Suspense>
    </main>
  );
}
