import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { vCategory, vCondition, vLoanStatus, vRole } from "./lib/constants";

export default defineSchema({
  users: defineTable({
    clerkUserId: v.string(),
    displayName: v.string(),
    email: v.optional(v.string()),
    role: vRole,
    isTrustedLender: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_clerk_user_id", ["clerkUserId"])
    .index("by_email", ["email"]),

  tools: defineTable({
    name: v.string(),
    category: vCategory,
    condition: vCondition,
    description: v.string(),
    ownerId: v.id("users"),
    isAvailable: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_available", ["isAvailable"])
    .index("by_category", ["category"]),

  loans: defineTable({
    toolId: v.id("tools"),
    // Keeps loan history readable after an admin removes the tool.
    toolNameSnapshot: v.string(),
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    status: vLoanStatus,
    // Calendar dates as YYYY-MM-DD; a loan is overdue when approved past endDate.
    startDate: v.string(),
    endDate: v.string(),
    note: v.optional(v.string()),
    requestedAt: v.number(),
    decidedAt: v.optional(v.number()),
    returnedAt: v.optional(v.number()),
  })
    .index("by_tool", ["toolId"])
    .index("by_tool_and_status", ["toolId", "status"])
    .index("by_owner", ["ownerId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_status", ["status"])
    .index("by_status_and_end_date", ["status", "endDate"]),

  reminderLogs: defineTable({
    loanId: v.id("loans"),
    reminderDate: v.string(),
    idempotencyKey: v.string(),
    channel: v.union(
      v.literal("mock"),
      v.literal("email"),
      v.literal("slack"),
      v.literal("discord"),
    ),
    status: v.union(v.literal("sent"), v.literal("failed")),
    summary: v.optional(v.string()),
    sentAt: v.number(),
  })
    .index("by_loan", ["loanId"])
    .index("by_idempotency_key", ["idempotencyKey"]),
});
