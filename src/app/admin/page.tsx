"use client";

import { Authenticated } from "convex/react";
import { AdminPanel } from "@/components/admin/admin-panel";
import { MemberGate } from "@/components/member-gate";
import { EmptyState } from "@/components/ui";

export default function AdminPage() {
  return (
    <main className="mx-auto w-full max-w-5xl space-y-8 px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
      <Authenticated>
        <MemberGate>
          {(me) =>
            me.role === "admin" ? (
              <AdminPanel />
            ) : (
              <EmptyState>Admin access required.</EmptyState>
            )
          }
        </MemberGate>
      </Authenticated>
    </main>
  );
}
