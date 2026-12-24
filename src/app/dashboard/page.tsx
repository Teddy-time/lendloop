"use client";

import { Authenticated } from "convex/react";
import { IncomingRequests } from "@/components/dashboard/incoming-requests";
import { MyListings } from "@/components/dashboard/my-listings";
import { MyRequests } from "@/components/dashboard/my-requests";
import { MemberGate } from "@/components/member-gate";

export default function DashboardPage() {
  return (
    <main className="mx-auto w-full max-w-5xl space-y-10 px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Dashboard</h1>
      <Authenticated>
        <MemberGate>
          {() => (
            <>
              <IncomingRequests />
              <MyRequests />
              <MyListings />
            </>
          )}
        </MemberGate>
      </Authenticated>
    </main>
  );
}
