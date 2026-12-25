import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin, requireCurrentUser } from "./lib/auth";
import { LIMITS, vCategory, vCondition } from "./lib/constants";
import { cleanText } from "./lib/validation";

const LIST_LIMIT = 200;

async function ownerSummaries(ctx: QueryCtx, tools: Doc<"tools">[]) {
  const owners = new Map<
    Id<"users">,
    { displayName: string; isTrustedLender: boolean } | null
  >();
  for (const tool of tools) {
    if (!owners.has(tool.ownerId)) {
      const owner = await ctx.db.get("users", tool.ownerId);
      owners.set(
        tool.ownerId,
        owner === null
          ? null
          : {
              displayName: owner.displayName,
              isTrustedLender: owner.isTrustedLender,
            },
      );
    }
  }
  return owners;
}

// Public and unauthenticated: name and category of available tools only.
export const listPublicCatalog = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_available", (q) => q.eq("isAvailable", true))
      .order("desc")
      .take(LIST_LIMIT);
    return tools.map((t) => ({ _id: t._id, name: t.name, category: t.category }));
  },
});

export const listForMembers = query({
  args: { category: v.optional(vCategory) },
  handler: async (ctx, args) => {
    const me = await requireCurrentUser(ctx);
    const tools =
      args.category !== undefined
        ? await ctx.db
            .query("tools")
            .withIndex("by_category", (q) => q.eq("category", args.category!))
            .order("desc")
            .take(LIST_LIMIT)
        : await ctx.db.query("tools").order("desc").take(LIST_LIMIT);

    const owners = await ownerSummaries(ctx, tools);
    const myOpenLoans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .order("desc")
      .take(LIST_LIMIT);
    const requestedToolIds = new Set(
      myOpenLoans
        .filter((l) => l.status === "pending" || l.status === "approved")
        .map((l) => l.toolId),
    );

    return tools.map((t) => {
      const owner = owners.get(t.ownerId);
      return {
        _id: t._id,
        name: t.name,
        category: t.category,
        condition: t.condition,
        description: t.description,
        isAvailable: t.isAvailable,
        isOwner: t.ownerId === me._id,
        hasOpenRequest: requestedToolIds.has(t._id),
        ownerDisplayName: owner?.displayName ?? "Former member",
        ownerIsTrustedLender: owner?.isTrustedLender ?? false,
      };
    });
  },
});

export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireCurrentUser(ctx);
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .take(LIST_LIMIT);
    return tools.map((t) => ({
      _id: t._id,
      name: t.name,
      category: t.category,
      condition: t.condition,
      description: t.description,
      isAvailable: t.isAvailable,
    }));
  },
});

export const listAllForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const tools = await ctx.db.query("tools").order("desc").take(500);
    const owners = await ownerSummaries(ctx, tools);
    return tools.map((t) => {
      const owner = owners.get(t.ownerId);
      return {
        _id: t._id,
        name: t.name,
        category: t.category,
        condition: t.condition,
        isAvailable: t.isAvailable,
        ownerId: t.ownerId,
        ownerDisplayName: owner?.displayName ?? "Former member",
        ownerIsTrustedLender: owner?.isTrustedLender ?? false,
      };
    });
  },
});

const toolFields = {
  name: v.string(),
  category: vCategory,
  condition: vCondition,
  description: v.string(),
};

export const create = mutation({
  args: toolFields,
  handler: async (ctx, args) => {
    const me = await requireCurrentUser(ctx);
    const now = Date.now();
    return await ctx.db.insert("tools", {
      name: cleanText(args.name, "Name", LIMITS.toolName),
      category: args.category,
      condition: args.condition,
      description: cleanText(
        args.description,
        "Description",
        LIMITS.toolDescription,
      ),
      ownerId: me._id,
      isAvailable: true,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: { toolId: v.id("tools"), ...toolFields },
  handler: async (ctx, args) => {
    const me = await requireCurrentUser(ctx);
    const tool = await ctx.db.get("tools", args.toolId);
    if (tool === null) {
      throw new ConvexError("Tool not found");
    }
    if (tool.ownerId !== me._id) {
      throw new ConvexError("Forbidden");
    }
    await ctx.db.patch("tools", args.toolId, {
      name: cleanText(args.name, "Name", LIMITS.toolName),
      category: args.category,
      condition: args.condition,
      description: cleanText(
        args.description,
        "Description",
        LIMITS.toolDescription,
      ),
      updatedAt: Date.now(),
    });
  },
});

// Owners may delete their own listing unless it is currently lent out.
// Admins may remove any listing; an active loan keeps its toolNameSnapshot and
// can still be marked returned. Pending requests on the tool are cancelled.
export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, args) => {
    const me = await requireCurrentUser(ctx);
    const tool = await ctx.db.get("tools", args.toolId);
    if (tool === null) {
      throw new ConvexError("Tool not found");
    }
    const isAdmin = me.role === "admin";
    if (tool.ownerId !== me._id && !isAdmin) {
      throw new ConvexError("Forbidden");
    }

    if (!isAdmin) {
      const activeLoan = await ctx.db
        .query("loans")
        .withIndex("by_tool_and_status", (q) =>
          q.eq("toolId", args.toolId).eq("status", "approved"),
        )
        .first();
      if (activeLoan !== null) {
        throw new ConvexError(
          "This tool is currently lent out. Mark it returned before deleting.",
        );
      }
    }

    const pending = await ctx.db
      .query("loans")
      .withIndex("by_tool_and_status", (q) =>
        q.eq("toolId", args.toolId).eq("status", "pending"),
      )
      .take(100);
    const now = Date.now();
    for (const loan of pending) {
      await ctx.db.patch("loans", loan._id, {
        status: "cancelled",
        decidedAt: now,
      });
      const borrower = await ctx.db.get("users", loan.borrowerId);
      await ctx.scheduler.runAfter(0, internal.notifications.sendLoanEvent, {
        eventId: `${loan._id}:loan.cancelled:${now}`,
        eventType: "loan.cancelled",
        loanId: loan._id,
        toolName: loan.toolNameSnapshot,
        startDate: loan.startDate,
        endDate: loan.endDate,
        status: "cancelled",
        actorRole: isAdmin ? "admin" : "owner",
        notify: "borrower",
        recipientDisplayName: borrower?.displayName ?? "Neighbor",
        occurredAt: now,
      });
    }

    await ctx.db.delete("tools", args.toolId);
  },
});
