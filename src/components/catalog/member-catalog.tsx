"use client";

import { useState, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import {
  CATEGORY_LABELS,
  CONDITION_LABELS,
  LIMITS,
  TOOL_CATEGORIES,
  type ToolCategory,
} from "@convex/lib/constants";
import {
  Badge,
  EmptyState,
  ErrorText,
  Loading,
  buttonClass,
  inputClass,
  todayLocal,
  useRunner,
} from "@/components/ui";

function BorrowForm({
  toolId,
  onDone,
}: {
  toolId: Id<"tools">;
  onDone: () => void;
}) {
  const requestBorrow = useMutation(api.loans.requestBorrow);
  const { pending, error, run } = useRunner();
  const today = todayLocal();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [note, setNote] = useState("");

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() =>
      requestBorrow({ toolId, startDate, endDate, note: note || undefined }),
    );
    if (ok) onDone();
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-2 border-t border-black/10 pt-3 dark:border-white/15">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs">
          From
          <input
            type="date"
            required
            min={today}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="text-xs">
          Until
          <input
            type="date"
            required
            min={startDate}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className={inputClass}
          />
        </label>
      </div>
      <input
        placeholder="Short note for the owner (optional)"
        maxLength={LIMITS.loanNote}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className={inputClass}
      />
      <ErrorText message={error} />
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={buttonClass()}>
          {pending ? "Sending..." : "Send request"}
        </button>
        <button type="button" onClick={onDone} className={buttonClass("secondary")}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function MemberCatalog() {
  const [category, setCategory] = useState<ToolCategory | "all">("all");
  const [openToolId, setOpenToolId] = useState<Id<"tools"> | null>(null);
  const tools = useQuery(api.tools.listForMembers, {
    category: category === "all" ? undefined : category,
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {(["all", ...TOOL_CATEGORIES] as const).map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              category === c
                ? "bg-emerald-600 text-white"
                : "bg-black/5 hover:bg-black/10 dark:bg-white/10 dark:hover:bg-white/15"
            }`}
          >
            {c === "all" ? "All" : CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>

      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <EmptyState>No tools in this category yet.</EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {tools.map((tool) => (
            <li
              key={tool._id}
              className="rounded-lg border border-black/10 p-4 dark:border-white/15"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-medium">{tool.name}</h3>
                  <p className="text-xs text-black/60 dark:text-white/60">
                    {CATEGORY_LABELS[tool.category]} · {CONDITION_LABELS[tool.condition]}
                  </p>
                </div>
                {tool.isAvailable ? (
                  <Badge tone="green">Available</Badge>
                ) : (
                  <Badge tone="amber">On loan</Badge>
                )}
              </div>
              <p className="mt-2 text-sm">{tool.description}</p>
              <div className="mt-3 flex items-center justify-between gap-2 text-xs text-black/60 dark:text-white/60">
                <span className="flex items-center gap-1.5">
                  {tool.isOwner ? "Your listing" : `Lent by ${tool.ownerDisplayName}`}
                  {tool.ownerIsTrustedLender && <Badge tone="blue">Trusted Lender</Badge>}
                </span>
                {!tool.isOwner && tool.isAvailable && !tool.hasOpenRequest && openToolId !== tool._id && (
                  <button onClick={() => setOpenToolId(tool._id)} className={buttonClass()}>
                    Request to borrow
                  </button>
                )}
                {tool.hasOpenRequest && <Badge tone="amber">Requested</Badge>}
              </div>
              {openToolId === tool._id && (
                <BorrowForm toolId={tool._id} onDone={() => setOpenToolId(null)} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
