"use client";

import { useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { CATEGORY_LABELS } from "@convex/lib/constants";
import { Badge, EmptyState, Loading } from "@/components/ui";

export function PublicCatalog() {
  const tools = useQuery(api.tools.listPublicCatalog);

  if (tools === undefined) return <Loading />;
  if (tools.length === 0) {
    return <EmptyState>No tools listed yet. Be the first to lend one!</EmptyState>;
  }

  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {tools.map((tool) => (
        <li
          key={tool._id}
          className="flex items-center justify-between gap-3 rounded-lg border border-black/10 px-4 py-3 dark:border-white/15"
        >
          <span className="font-medium">{tool.name}</span>
          <Badge>{CATEGORY_LABELS[tool.category]}</Badge>
        </li>
      ))}
    </ul>
  );
}
