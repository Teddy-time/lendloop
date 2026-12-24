"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { useAuth } from "@clerk/nextjs";
import {
  ConvexReactClient,
  useConvexAuth,
  useMutation,
} from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { api } from "@convex/_generated/api";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!convexUrl) {
  throw new Error("Missing NEXT_PUBLIC_CONVEX_URL in .env.local");
}
const convex = new ConvexReactClient(convexUrl);

// Creates the caller's `users` row (role "user") the first time they sign in.
function UserInitializer() {
  const { isAuthenticated } = useConvexAuth();
  const ensureCurrentUser = useMutation(api.users.ensureCurrentUser);
  const done = useRef(false);

  useEffect(() => {
    if (!isAuthenticated) {
      done.current = false;
      return;
    }
    if (done.current) {
      return;
    }
    done.current = true;
    ensureCurrentUser().catch(() => {
      done.current = false;
    });
  }, [isAuthenticated, ensureCurrentUser]);

  return null;
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
      <UserInitializer />
      {children}
    </ConvexProviderWithClerk>
  );
}
