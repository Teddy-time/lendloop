import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdmin, requireCurrentUser } from "./lib/auth";
import { LIMITS } from "./lib/constants";
import { cleanOptionalText, validateLoanDates } from "./lib/validation";

const LIST_LIMIT = 200;

async function displayNames(ctx: QueryCtx, ids: Id<"users">[]) {
  const names = new Map<Id<"users">, string>();
  for (const id of ids) {
    if (!names.has(id)) {
      const user = await ctx.db.get("users", id);
      names.set(id, user?.displayName ?? "Former member");
    }
  }
  return names;
}

async function reminderSummary(ctx: QueryCtx, loanId: Id<"loans">) {
  const logs = await ctx.db
    .query("reminderLogs")
    .withIndex("by_loan", (q) => q.eq("loanId", loanId))
    .order("desc")
    .take(50);
  const sent = logs.filter((l) => l.status === "sent");
  return {
    reminderCount: sent.length,
    lastReminderAt: sent[0]?.sentAt ?? null,
  };
}

function loanView(loan: Doc<"loans">) {
  return {
    _id: loan._id,
    toolId: loan.toolId,
    toolName: loan.toolNameSnapshot,
    status: loan.status,
    startDate: loan.startDate,
    endDate: loan.endDate,
    note: loan.note ?? null,
    requestedAt: loan.requestedAt,
    decidedAt: loan.decidedAt ?? null,
    returnedAt: loan.returnedAt ?? null,
  };
}

export const requestBorrow = mutation({
  args: {
    toolId: v.id("tools"),
    startDate: v.string(),
    endDate: v.string(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const me = await requireCurrentUser(ctx);
    const now = Date.now();
    validateLoanDates(args.startDate, args.endDate, now);
    const note = cleanOptionalText(args.note, "Note", LIMITS.loanNote);

    const tool = await ctx.db.get("tools", args.toolId);
    if (tool === null) {
      throw new ConvexError("Tool not found");
    }
    if (tool.ownerId === me._id) {
      throw new ConvexError("You cannot borrow your own tool");
    }
    if (!tool.isAvailable) {
      throw new ConvexError("This tool is currently lent out");
    }

    for (const status of ["pending", "approved"] as const) {
      const open = await ctx.db
        .query("loans")
        .withIndex("by_tool_and_status", (q) =>
          q.eq("toolId", args.toolId).eq("status", status),
        )
        .take(100);
      if (open.some((l) => l.borrowerId === me._id)) {
        throw new ConvexError("You already have an open request for this tool");
      }
    }

    const loanId = await ctx.db.insert("loans", {
      toolId: tool._id,
      toolNameSnapshot: tool.name,
      ownerId: tool.ownerId,
      borrowerId: me._id,
      status: "pending",
      startDate: args.startDate,
      endDate: args.endDate,
      note,
      requestedAt: now,
    });
    const owner = await ctx.db.get("users", tool.ownerId);
    await ctx.scheduler.runAfter(0, internal.notifications.sendLoanEvent, {
      eventId: `${loanId}:loan.requested:${now}`,
      eventType: "loan.requested",
      loanId,
      toolName: tool.name,
      startDate: args.startDate,
      endDate: args.endDate,
      status: "pending",
      actorRole: "borrower",
      notify: "owner",
      recipientDisplayName: owner?.displayName ?? "Neighbor",
      occurredAt: now,
    });
    return loanId;
  },
});

export const listIncomingForOwner = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireCurrentUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_owner", (q) => q.eq("ownerId", me._id))
      .order("desc")
      .take(LIST_LIMIT);
    const names = await displayNames(
      ctx,
      loans.map((l) => l.borrowerId),
    );
    return loans.map((l) => ({
      ...loanView(l),
      borrowerDisplayName: names.get(l.borrowerId) ?? "Former member",
    }));
  },
});

export const listMyBorrowRequests = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireCurrentUser(ctx);
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", me._id))
      .order("desc")
      .take(LIST_LIMIT);
    const names = await displayNames(
      ctx,
      loans.map((l) => l.ownerId),
    );
    return await Promise.all(
      loans.map(async (l) => ({
        ...loanView(l),
        ownerDisplayName: names.get(l.ownerId) ?? "Former member",
        ...(await reminderSummary(ctx, l._id)),
      })),
    );
  },
});

export const listAllForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const loans = await ctx.db.query("loans").order("desc").take(500);
    const names = await displayNames(
      ctx,
      loans.flatMap((l) => [l.ownerId, l.borrowerId]),
    );
    return await Promise.all(
      loans.map(async (l) => ({
        ...loanView(l),
        ownerDisplayName: names.get(l.ownerId) ?? "Former member",
        borrowerDisplayName: names.get(l.borrowerId) ?? "Former member",
        ...(await reminderSummary(ctx, l._id)),
      })),
    );
  },
});

export const respondToRequest = mutation({
  args: {
    loanId: v.id("loans"),
    decision: v.union(v.literal("approved"), v.literal("declined")),
  },
  handler: async (ctx, args) => {
    const me = await requireCurrentUser(ctx);
    const loan = await ctx.db.get("loans", args.loanId);
    if (loan === null) {
      throw new ConvexError("Request not found");
    }
    if (loan.ownerId !== me._id) {
      throw new ConvexError("Forbidden");
    }
    if (loan.status !== "pending") {
      throw new ConvexError(`Request is already ${loan.status}`);
    }
    const now = Date.now();

    if (args.decision === "approved") {
      // Mutations are serializable transactions, so this check and the patches
      // below cannot interleave with a concurrent approval.
      const tool = await ctx.db.get("tools", loan.toolId);
      if (tool === null) {
        throw new ConvexError("This tool no longer exists");
      }
      if (!tool.isAvailable) {
        throw new ConvexError("This tool is already lent out");
      }
      await ctx.db.patch("tools", tool._id, {
        isAvailable: false,
        updatedAt: now,
      });
    }

    await ctx.db.patch("loans", loan._id, {
      status: args.decision,
      decidedAt: now,
    });
    const borrower = await ctx.db.get("users", loan.borrowerId);
    const eventType =
      args.decision === "approved" ? "loan.approved" : "loan.declined";
    await ctx.scheduler.runAfter(0, internal.notifications.sendLoanEvent, {
      eventId: `${loan._id}:${eventType}:${now}`,
      eventType,
      loanId: loan._id,
      toolName: loan.toolNameSnapshot,
      startDate: loan.startDate,
      endDate: loan.endDate,
      status: args.decision,
      actorRole: "owner",
      notify: "borrower",
      recipientDisplayName: borrower?.displayName ?? "Neighbor",
      occurredAt: now,
    });
  },
});

export const cancelRequest = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const me = await requireCurrentUser(ctx);
    const loan = await ctx.db.get("loans", args.loanId);
    if (loan === null) {
      throw new ConvexError("Request not found");
    }
    if (loan.borrowerId !== me._id) {
      throw new ConvexError("Forbidden");
    }
    if (loan.status !== "pending") {
      throw new ConvexError(`Request is already ${loan.status}`);
    }
    const now = Date.now();
    await ctx.db.patch("loans", loan._id, {
      status: "cancelled",
      decidedAt: now,
    });
    const owner = await ctx.db.get("users", loan.ownerId);
    await ctx.scheduler.runAfter(0, internal.notifications.sendLoanEvent, {
      eventId: `${loan._id}:loan.cancelled:${now}`,
      eventType: "loan.cancelled",
      loanId: loan._id,
      toolName: loan.toolNameSnapshot,
      startDate: loan.startDate,
      endDate: loan.endDate,
      status: "cancelled",
      actorRole: "borrower",
      notify: "owner",
      recipientDisplayName: owner?.displayName ?? "Neighbor",
      occurredAt: now,
    });
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, args) => {
    const me = await requireCurrentUser(ctx);
    const loan = await ctx.db.get("loans", args.loanId);
    if (loan === null) {
      throw new ConvexError("Loan not found");
    }
    if (loan.ownerId !== me._id && me.role !== "admin") {
      throw new ConvexError("Forbidden");
    }
    if (loan.status !== "approved") {
      throw new ConvexError("Only approved loans can be marked returned");
    }
    const now = Date.now();
    await ctx.db.patch("loans", loan._id, {
      status: "returned",
      returnedAt: now,
    });
    const tool = await ctx.db.get("tools", loan.toolId);
    if (tool !== null) {
      await ctx.db.patch("tools", tool._id, {
        isAvailable: true,
        updatedAt: now,
      });
    }
    const borrower = await ctx.db.get("users", loan.borrowerId);
    await ctx.scheduler.runAfter(0, internal.notifications.sendLoanEvent, {
      eventId: `${loan._id}:loan.returned:${now}`,
      eventType: "loan.returned",
      loanId: loan._id,
      toolName: loan.toolNameSnapshot,
      startDate: loan.startDate,
      endDate: loan.endDate,
      status: "returned",
      actorRole: me.role === "admin" ? "admin" : "owner",
      notify: "borrower",
      recipientDisplayName: borrower?.displayName ?? "Neighbor",
      occurredAt: now,
    });
  },
});
