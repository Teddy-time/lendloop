"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import {
  EmptyState,
  ErrorText,
  Loading,
  LoanStatusBadge,
  Section,
  buttonClass,
  formatRelative,
  useRunner,
} from "@/components/ui";

function CancelButton({ loanId }: { loanId: Id<"loans"> }) {
  const cancel = useMutation(api.loans.cancelRequest);
  const { pending, error, run } = useRunner();
  return (
    <div className="text-right">
      <button
        disabled={pending}
        onClick={() => run(() => cancel({ loanId }))}
        className={buttonClass("secondary")}
      >
        Cancel request
      </button>
      <ErrorText message={error} />
    </div>
  );
}

export function MyRequests() {
  const loans = useQuery(api.loans.listMyBorrowRequests);

  return (
    <Section title="My requests" description="Tools you asked to borrow.">
      {loans === undefined ? (
        <Loading />
      ) : loans.length === 0 ? (
        <EmptyState>You have not requested any tools yet.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {loans.map((loan) => (
            <li
              key={loan._id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-black/10 p-4 dark:border-white/15"
            >
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-medium">{loan.toolName}</h3>
                  <LoanStatusBadge status={loan.status} endDate={loan.endDate} />
                </div>
                <p className="text-xs text-black/60 dark:text-white/60">
                  From {loan.ownerDisplayName} · {loan.startDate} → {loan.endDate}
                </p>
                {loan.lastReminderAt !== null && (
                  <p className="mt-1 text-xs text-black/60 dark:text-white/60">
                    Reminder sent {formatRelative(loan.lastReminderAt)}
                    {loan.reminderCount > 1 && ` (${loan.reminderCount} total)`}
                  </p>
                )}
              </div>
              {loan.status === "pending" && <CancelButton loanId={loan._id} />}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
