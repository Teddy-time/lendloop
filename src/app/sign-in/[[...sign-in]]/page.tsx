import { Suspense } from "react";
import { SignIn } from "@clerk/nextjs";

export default function SignInPage() {
  return (
    <main className="flex flex-1 justify-center px-4 py-12">
      <Suspense>
        <SignIn />
      </Suspense>
    </main>
  );
}
