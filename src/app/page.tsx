"use client";

import { SignInButton } from "@clerk/nextjs";
import { AuthLoading, Authenticated, Unauthenticated } from "convex/react";
import { MemberCatalog } from "@/components/catalog/member-catalog";
import { PublicCatalog } from "@/components/catalog/public-catalog";
import { MemberGate } from "@/components/member-gate";
import { Loading, buttonClass } from "@/components/ui";

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-5xl space-y-8 px-4 py-10">
      <section className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Borrow what you need. Lend what you don&apos;t.
        </h1>
        <p className="max-w-2xl text-black/60 dark:text-white/60">
          LendLoop is a neighborhood tool-lending board. List the tools sitting
          in your garage and borrow the ones you only need once a year.
        </p>
        <Unauthenticated>
          <SignInButton mode="modal">
            <button className={buttonClass()}>Sign in to lend or borrow</button>
          </SignInButton>
        </Unauthenticated>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Available tools</h2>
        <Unauthenticated>
          <PublicCatalog />
        </Unauthenticated>
        <Authenticated>
          <MemberGate>{() => <MemberCatalog />}</MemberGate>
        </Authenticated>
        <AuthLoading>
          <Loading />
        </AuthLoading>
      </section>
    </main>
  );
}
