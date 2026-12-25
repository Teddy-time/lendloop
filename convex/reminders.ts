import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { assertValidDate, cleanOptionalText } from "./lib/validation";

const OVERDUE_LIMIT = 200;
const MAX_SUMMARY = 300;

export const vReminderChannel = v.union(
  v.literal("mock"),
  v.literal("email"),
  v.literal("slack"),
  v.literal("discord"),
);

export const vReminderStatus = v.union(v.literal("sent"), v.literal("failed"));

// Returns minimal fields for approved loans whose endDate is strictly before
// asOfDate. Never exposes emails, Clerk IDs, or full user documents.
export const listOverdueLoansForN8n = internalQuery({
  args: { asOfDate: v.string() },
  handler: async (ctx, args) => {
    assertValidDate(args.asOfDate, "asOfDate");

    const overdue = await ctx.db
      .query("loans")
      .withIndex("by_status_and_end_date", (q) =>
        q.eq("status", "approved").lt("endDate", args.asOfDate),
      )
      .take(OVERDUE_LIMIT);

    const names = new Map<Id<"users">, string>();
    for (const loan of overdue) {
      for (const userId of [loan.ownerId, loan.borrowerId]) {
        if (!names.has(userId)) {
          const user = await ctx.db.get("users", userId);
          names.set(userId, user?.displayName ?? "Former member");
        }
      }
    }

    return await Promise.all(
      overdue.map(async (loan) => {
        const idempotencyKey = `${loan._id}:${args.asOfDate}`;
        const existing = await ctx.db
          .query("reminderLogs")
          .withIndex("by_idempotency_key", (q) =>
            q.eq("idempotencyKey", idempotencyKey),
          )
          .first();

        return {
          loanId: loan._id,
          toolName: loan.toolNameSnapshot,
          borrowerDisplayName: names.get(loan.borrowerId) ?? "Former member",
          ownerDisplayName: names.get(loan.ownerId) ?? "Former member",
          startDate: loan.startDate,
          endDate: loan.endDate,
          reminderDate: args.asOfDate,
          idempotencyKey,
          alreadyRemindedToday: existing !== null,
        };
      }),
    );
  },
});

// Atomic idempotent write-back: lookup and insert run in one serializable
// mutation transaction, so concurrent or retried calls cannot duplicate rows.
export const recordReminderLog = internalMutation({
  args: {
    // Plain string so malformed IDs from n8n become a ConvexError (HTTP 400),
    // not an argument-validation failure (HTTP 500).
    loanId: v.string(),
    reminderDate: v.string(),
    idempotencyKey: v.string(),
    channel: vReminderChannel,
    status: vReminderStatus,
    summary: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertValidDate(args.reminderDate, "reminderDate");
    const expectedKey = `${args.loanId}:${args.reminderDate}`;
    if (args.idempotencyKey !== expectedKey) {
      throw new ConvexError("Invalid idempotencyKey format");
    }

    const loanId = ctx.db.normalizeId("loans", args.loanId);
    const loan = loanId === null ? null : await ctx.db.get("loans", loanId);
    if (loan === null) {
      throw new ConvexError("Loan not found");
    }

    const existing = await ctx.db
      .query("reminderLogs")
      .withIndex("by_idempotency_key", (q) =>
        q.eq("idempotencyKey", args.idempotencyKey),
      )
      .first();
    if (existing !== null) {
      return { ok: true, duplicate: true, reminderLogId: existing._id };
    }

    const summary = cleanOptionalText(args.summary, "Summary", MAX_SUMMARY);
    const reminderLogId = await ctx.db.insert("reminderLogs", {
      loanId: loan._id,
      reminderDate: args.reminderDate,
      idempotencyKey: args.idempotencyKey,
      channel: args.channel,
      status: args.status,
      summary,
      sentAt: Date.now(),
    });
    return { ok: true, duplicate: false, reminderLogId };
  },
});
