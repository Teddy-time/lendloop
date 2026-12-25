import { v } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalAction } from "./_generated/server";
import {
  EVENT_HEADER,
  EVENT_ID_HEADER,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  signHmac,
} from "./lib/hmac";

const RETRY_DELAYS_MS = [30_000, 120_000, 600_000] as const;

export const vLoanEventType = v.union(
  v.literal("loan.requested"),
  v.literal("loan.approved"),
  v.literal("loan.declined"),
  v.literal("loan.cancelled"),
  v.literal("loan.returned"),
);

export const vActorRole = v.union(
  v.literal("borrower"),
  v.literal("owner"),
  v.literal("admin"),
  v.literal("system"),
);

export const vNotifyTarget = v.union(v.literal("owner"), v.literal("borrower"));

// Dispatches a minimal, HMAC-signed loan lifecycle event to n8n.
// Convex scheduled actions run at most once, so transient delivery errors
// reschedule this action with exponential backoff (4 attempts total).
export const sendLoanEvent = internalAction({
  args: {
    eventId: v.string(),
    eventType: vLoanEventType,
    loanId: v.id("loans"),
    toolName: v.string(),
    startDate: v.string(),
    endDate: v.string(),
    status: v.string(),
    actorRole: vActorRole,
    notify: vNotifyTarget,
    recipientDisplayName: v.string(),
    occurredAt: v.number(),
    attempt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const webhookUrl = env.N8N_WEBHOOK_URL?.trim();
    const secret = env.N8N_WEBHOOK_SECRET?.trim();
    if (!webhookUrl || !secret) {
      console.warn(
        "[notifications] Skipping loan event dispatch: N8N_WEBHOOK_URL or N8N_WEBHOOK_SECRET is not set on this deployment.",
      );
      return { skipped: true };
    }

    const attempt = args.attempt ?? 1;
    const payload = {
      eventId: args.eventId,
      eventType: args.eventType,
      loanId: args.loanId,
      toolName: args.toolName,
      startDate: args.startDate,
      endDate: args.endDate,
      status: args.status,
      actorRole: args.actorRole,
      notify: args.notify,
      recipientDisplayName: args.recipientDisplayName,
      occurredAt: args.occurredAt,
    };

    const rawBody = JSON.stringify(payload);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = await signHmac({ secret, timestamp, rawBody });

    let failureReason: string | null = null;
    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [TIMESTAMP_HEADER]: timestamp,
          [SIGNATURE_HEADER]: signature,
          [EVENT_HEADER]: args.eventType,
          [EVENT_ID_HEADER]: args.eventId,
        },
        body: rawBody,
      });

      if (response.ok) {
        return { ok: true, attempt };
      }
      failureReason = `n8n webhook returned HTTP ${response.status}`;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Network error";
      failureReason = `n8n webhook request failed: ${msg}`;
    }

    const retryDelay = RETRY_DELAYS_MS[attempt - 1];
    if (retryDelay !== undefined) {
      console.warn(
        `[notifications] ${args.eventType} (${args.eventId}) attempt ${attempt} failed (${failureReason}); retrying in ${retryDelay / 1000}s.`,
      );
      await ctx.scheduler.runAfter(
        retryDelay,
        internal.notifications.sendLoanEvent,
        { ...args, attempt: attempt + 1 },
      );
      return { ok: false, retrying: true, attempt };
    }

    console.error(
      `[notifications] ${args.eventType} (${args.eventId}) permanently failed after ${attempt} attempts: ${failureReason}`,
    );
    throw new Error(failureReason);
  },
});
