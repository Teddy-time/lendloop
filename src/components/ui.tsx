"use client";

import { useState, type ReactNode } from "react";
import type { LoanStatus } from "@convex/lib/constants";
import { errorMessage } from "@/lib/errors";

export const inputClass =
  "w-full rounded-md border border-black/15 bg-transparent px-2.5 py-1.5 text-sm outline-none focus:border-emerald-600 dark:border-white/20";

const buttonVariants = {
  primary: "bg-emerald-600 text-white hover:bg-emerald-700",
  secondary:
    "border border-black/15 hover:bg-black/5 dark:border-white/20 dark:hover:bg-white/10",
  danger: "border border-red-600/40 text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950",
} as const;

export function buttonClass(variant: keyof typeof buttonVariants = "primary") {
  return `rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${buttonVariants[variant]}`;
}

const badgeTones = {
  neutral: "bg-black/5 text-black/70 dark:bg-white/10 dark:text-white/70",
  green: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  amber: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  red: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  blue: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",
} as const;

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: keyof typeof badgeTones;
}) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${badgeTones[tone]}`}
    >
      {children}
    </span>
  );
}

export function todayLocal(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

export function isOverdue(status: LoanStatus, endDate: string): boolean {
  return status === "approved" && endDate < todayLocal();
}

const statusTones: Record<LoanStatus, keyof typeof badgeTones> = {
  pending: "amber",
  approved: "green",
  declined: "red",
  returned: "neutral",
  cancelled: "neutral",
};

export function LoanStatusBadge({
  status,
  endDate,
}: {
  status: LoanStatus;
  endDate: string;
}) {
  if (isOverdue(status, endDate)) {
    return <Badge tone="red">Overdue</Badge>;
  }
  const label = status === "approved" ? "On loan" : status;
  return <Badge tone={statusTones[status]}>{label}</Badge>;
}

export function formatRelative(ms: number): string {
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

export function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {description && (
          <p className="text-sm text-black/60 dark:text-white/60">{description}</p>
        )}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-lg border border-dashed border-black/15 px-4 py-6 text-center text-sm text-black/60 dark:border-white/20 dark:text-white/60">
      {children}
    </p>
  );
}

export function Loading() {
  return (
    <div className="space-y-2">
      <div className="h-14 animate-pulse rounded-lg bg-black/5 dark:bg-white/10" />
      <div className="h-14 animate-pulse rounded-lg bg-black/5 dark:bg-white/10" />
    </div>
  );
}

export function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return <p className="text-sm text-red-700 dark:text-red-400">{message}</p>;
}

// Runs a mutation and keeps a friendly error message instead of throwing.
export function useRunner() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(fn: () => Promise<unknown>): Promise<boolean> {
    setPending(true);
    setError(null);
    try {
      await fn();
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setPending(false);
    }
  }

  return { pending, error, run };
}
