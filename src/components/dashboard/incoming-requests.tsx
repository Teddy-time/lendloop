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
  useRunner,
} from "@/components/ui";

function RequestActions({
  loanId,
  status,
}: {
  loanId: Id<"loans">;
  status: string;
}) {
  const respond = useMutation(api.loans.respondToRequest);
  const markReturned = useMutation(api.loans.markReturned);
  const { pending, error, run } = useRunner();

  return (
    <div className="space-y-1 text-right">
      <div className="flex justify-end gap-2">
        {status === "pending" && (
          <>
            <button
              disabled={pending}
              onClick={() => run(() => respond({ loanId, decision: "approved" }))}
              className={buttonClass()}
            >
              Approve
            </button>
            <button
              disabled={pending}
              onClick={() => run(() => respond({ loanId, decision: "declined" }))}
              className={buttonClass("secondary")}
            >
              Decline
            </button>
          </>
        )}
        {status === "approved" && (
          <button
            disabled={pending}
            onClick={() => run(() => markReturned({ loanId }))}
            className={buttonClass("secondary")}
          >
            Mark returned
          </button>
        )}
      </div>
      <ErrorText message={error} />
    </div>
  );
}

export function IncomingRequests() {
  const loans = useQuery(api.loans.listIncomingForOwner);

  return (
    <Section title="Incoming requests" description="Neighbors who want to borrow your tools.">
      {loans === undefined ? (
        <Loading />
      ) : loans.length === 0 ? (
        <EmptyState>No requests for your tools yet.</EmptyState>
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
                  {loan.borrowerDisplayName} · {loan.startDate} → {loan.endDate}
                </p>
                {loan.note && <p className="mt-1 text-sm italic">“{loan.note}”</p>}
              </div>
              <RequestActions loanId={loan._id} status={loan.status} />
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
