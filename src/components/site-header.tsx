"use client";

import Link from "next/link";
import { SignInButton, UserButton } from "@clerk/nextjs";
import {
  AuthLoading,
  Authenticated,
  Unauthenticated,
  useQuery,
} from "convex/react";
import { api } from "@convex/_generated/api";

function MemberNav() {
  const me = useQuery(api.users.me);
  return (
    <>
      <Link href="/dashboard" className="hover:text-emerald-700">
        Dashboard
      </Link>
      {me?.role === "admin" && (
        <Link href="/admin" className="hover:text-emerald-700">
          Admin
        </Link>
      )}
      <UserButton />
    </>
  );
}

export function SiteHeader() {
  return (
    <header className="border-b border-black/10 dark:border-white/10">
      <nav className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          Lend<span className="text-emerald-600">Loop</span>
        </Link>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/" className="hover:text-emerald-700">
            Catalog
          </Link>
          <Authenticated>
            <MemberNav />
          </Authenticated>
          <Unauthenticated>
            <SignInButton mode="modal">
              <button className="rounded-md bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-700">
                Sign in
              </button>
            </SignInButton>
          </Unauthenticated>
          <AuthLoading>
            <span className="h-7 w-16 animate-pulse rounded-md bg-black/10 dark:bg-white/10" />
          </AuthLoading>
        </div>
      </nav>
    </header>
  );
}
