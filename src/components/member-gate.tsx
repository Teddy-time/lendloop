"use client";

import type { ReactNode } from "react";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@convex/_generated/api";
import { Loading } from "@/components/ui";

export type Me = NonNullable<FunctionReturnType<typeof api.users.me>>;

// Waits until the caller's Convex profile exists so member-only queries,
// which require it server-side, never fire too early.
export function MemberGate({ children }: { children: (me: Me) => ReactNode }) {
  const me = useQuery(api.users.me);
  if (me === undefined || me === null) {
    return <Loading />;
  }
  return <>{children(me)}</>;
}
