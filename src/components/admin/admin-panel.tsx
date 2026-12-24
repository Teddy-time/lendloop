"use client";

import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { CATEGORY_LABELS } from "@convex/lib/constants";
import {
  Badge,
  EmptyState,
  ErrorText,
  Loading,
  LoanStatusBadge,
  Section,
  buttonClass,
  formatRelative,
  useRunner,
} from "@/components/ui";

function RemoveListingButton({ toolId, name }: { toolId: Id<"tools">; name: string }) {
  const remove = useMutation(api.tools.remove);
  const { pending, error, run } = useRunner();
  return (
    <div className="text-right">
      <button
        disabled={pending}
        onClick={() => {
          if (window.confirm(`Remove "${name}" for everyone?`)) {
            void run(() => remove({ toolId }));
          }
        }}
        className={buttonClass("danger")}
      >
        Remove
      </button>
      <ErrorText message={error} />
    </div>
  );
}

function TrustToggle({ userId, trusted }: { userId: Id<"users">; trusted: boolean }) {
  const setTrusted = useMutation(api.users.setTrustedLender);
  const { pending, error, run } = useRunner();
  return (
    <div className="text-right">
      <button
        disabled={pending}
        onClick={() => run(() => setTrusted({ userId, isTrustedLender: !trusted }))}
        className={buttonClass(trusted ? "secondary" : "primary")}
      >
        {trusted ? "Remove Trusted Lender" : "Mark Trusted Lender"}
      </button>
      <ErrorText message={error} />
    </div>
  );
}

const rowClass =
  "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-black/10 px-4 py-3 dark:border-white/15";

// Rendered only for admins as a UX convenience. Every query and mutation used
// here calls requireAdmin (or an owner/admin check) on the server, so a
// non-admin calling them directly gets "Forbidden".
export function AdminPanel() {
  const users = useQuery(api.users.listUsersForAdmin);
  const tools = useQuery(api.tools.listAllForAdmin);
  const loans = useQuery(api.loans.listAllForAdmin);

  return (
    <div className="space-y-10">
      <Section title="Members" description="Mark reliable lenders as Trusted Lenders.">
        {users === undefined ? (
          <Loading />
        ) : (
          <ul className="space-y-2">
            {users.map((u) => (
              <li key={u._id} className={rowClass}>
                <span className="flex items-center gap-2">
                  <span className="font-medium">{u.displayName}</span>
                  {u.role === "admin" && <Badge>admin</Badge>}
                  {u.isTrustedLender && <Badge tone="blue">Trusted Lender</Badge>}
                </span>
                <TrustToggle userId={u._id} trusted={u.isTrustedLender} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="All listings">
        {tools === undefined ? (
          <Loading />
        ) : tools.length === 0 ? (
          <EmptyState>No listings.</EmptyState>
        ) : (
          <ul className="space-y-2">
            {tools.map((t) => (
              <li key={t._id} className={rowClass}>
                <span>
                  <span className="font-medium">{t.name}</span>{" "}
                  <span className="text-xs text-black/60 dark:text-white/60">
                    {CATEGORY_LABELS[t.category]} · by {t.ownerDisplayName}
                  </span>{" "}
                  {!t.isAvailable && <Badge tone="amber">On loan</Badge>}
                </span>
                <RemoveListingButton toolId={t._id} name={t.name} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="All loans">
        {loans === undefined ? (
          <Loading />
        ) : loans.length === 0 ? (
          <EmptyState>No loans yet.</EmptyState>
        ) : (
          <ul className="space-y-2">
            {loans.map((l) => (
              <li key={l._id} className={rowClass}>
                <span>
                  <span className="font-medium">{l.toolName}</span>{" "}
                  <span className="text-xs text-black/60 dark:text-white/60">
                    {l.ownerDisplayName} → {l.borrowerDisplayName} · {l.startDate} → {l.endDate}
                    {l.lastReminderAt !== null &&
                      ` · ${l.reminderCount} reminder(s), last ${formatRelative(l.lastReminderAt)}`}
                  </span>
                </span>
                <LoanStatusBadge status={l.status} endDate={l.endDate} />
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
