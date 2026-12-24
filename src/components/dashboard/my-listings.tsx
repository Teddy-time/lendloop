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
  TOOL_CONDITIONS,
  type ToolCategory,
  type ToolCondition,
} from "@convex/lib/constants";
import {
  Badge,
  EmptyState,
  ErrorText,
  Loading,
  Section,
  buttonClass,
  inputClass,
  useRunner,
} from "@/components/ui";

type ToolInput = {
  name: string;
  category: ToolCategory;
  condition: ToolCondition;
  description: string;
};

const EMPTY_TOOL: ToolInput = {
  name: "",
  category: "power_tools",
  condition: "good",
  description: "",
};

function ToolForm({
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial: ToolInput;
  submitLabel: string;
  onSubmit: (values: ToolInput) => Promise<unknown>;
  onCancel?: () => void;
}) {
  const [values, setValues] = useState(initial);
  const { pending, error, run } = useRunner();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const ok = await run(() => onSubmit(values));
    if (ok && !onCancel) setValues(EMPTY_TOOL);
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-3">
        <input
          required
          placeholder="Tool name"
          maxLength={LIMITS.toolName}
          value={values.name}
          onChange={(e) => setValues({ ...values, name: e.target.value })}
          className={inputClass}
        />
        <select
          value={values.category}
          onChange={(e) =>
            setValues({ ...values, category: e.target.value as ToolCategory })
          }
          className={inputClass}
        >
          {TOOL_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {CATEGORY_LABELS[c]}
            </option>
          ))}
        </select>
        <select
          value={values.condition}
          onChange={(e) =>
            setValues({ ...values, condition: e.target.value as ToolCondition })
          }
          className={inputClass}
        >
          {TOOL_CONDITIONS.map((c) => (
            <option key={c} value={c}>
              {CONDITION_LABELS[c]}
            </option>
          ))}
        </select>
      </div>
      <textarea
        required
        rows={2}
        placeholder="Short description"
        maxLength={LIMITS.toolDescription}
        value={values.description}
        onChange={(e) => setValues({ ...values, description: e.target.value })}
        className={inputClass}
      />
      <ErrorText message={error} />
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className={buttonClass()}>
          {pending ? "Saving..." : submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className={buttonClass("secondary")}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

function DeleteButton({ toolId }: { toolId: Id<"tools"> }) {
  const remove = useMutation(api.tools.remove);
  const { pending, error, run } = useRunner();
  return (
    <div className="text-right">
      <button
        disabled={pending}
        onClick={() => {
          if (window.confirm("Delete this listing?")) {
            void run(() => remove({ toolId }));
          }
        }}
        className={buttonClass("danger")}
      >
        Delete
      </button>
      <ErrorText message={error} />
    </div>
  );
}

export function MyListings() {
  const tools = useQuery(api.tools.listMine);
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  const [editingId, setEditingId] = useState<Id<"tools"> | null>(null);

  return (
    <Section title="My listings" description="Tools you are lending to neighbors.">
      <div className="rounded-lg border border-black/10 p-4 dark:border-white/15">
        <ToolForm initial={EMPTY_TOOL} submitLabel="List tool" onSubmit={(v) => create(v)} />
      </div>
      {tools === undefined ? (
        <Loading />
      ) : tools.length === 0 ? (
        <EmptyState>You have not listed any tools yet.</EmptyState>
      ) : (
        <ul className="space-y-2">
          {tools.map((tool) => (
            <li key={tool._id} className="rounded-lg border border-black/10 p-4 dark:border-white/15">
              {editingId === tool._id ? (
                <ToolForm
                  initial={{
                    name: tool.name,
                    category: tool.category,
                    condition: tool.condition,
                    description: tool.description,
                  }}
                  submitLabel="Save"
                  onSubmit={async (v) => {
                    await update({ toolId: tool._id, ...v });
                    setEditingId(null);
                  }}
                  onCancel={() => setEditingId(null)}
                />
              ) : (
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-medium">{tool.name}</h3>
                      {tool.isAvailable ? (
                        <Badge tone="green">Available</Badge>
                      ) : (
                        <Badge tone="amber">On loan</Badge>
                      )}
                    </div>
                    <p className="text-xs text-black/60 dark:text-white/60">
                      {CATEGORY_LABELS[tool.category]} · {CONDITION_LABELS[tool.condition]}
                    </p>
                    <p className="mt-1 text-sm">{tool.description}</p>
                  </div>
                  <div className="flex shrink-0 items-start gap-2">
                    <button onClick={() => setEditingId(tool._id)} className={buttonClass("secondary")}>
                      Edit
                    </button>
                    <DeleteButton toolId={tool._id} />
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
