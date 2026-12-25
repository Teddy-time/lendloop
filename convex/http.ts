import { httpRouter } from "convex/server";
import { ConvexError } from "convex/values";
import { z } from "zod";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { env, httpAction } from "./_generated/server";
import {
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  verifyHmacSignature,
} from "./lib/hmac";
import { todayUtc } from "./lib/validation";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const overdueRequestSchema = z.object({
  asOfDate: z.string().regex(DATE_RE, "Expected YYYY-MM-DD").optional(),
});

const reminderLogSchema = z.object({
  loanId: z.string().min(1).max(128),
  reminderDate: z.string().regex(DATE_RE, "Expected YYYY-MM-DD"),
  idempotencyKey: z.string().min(1).max(128),
  channel: z.enum(["mock", "email", "slack", "discord"]),
  status: z.enum(["sent", "failed"]),
  summary: z.string().max(300).optional(),
});

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

async function verifySignedJsonRequest(
  request: Request,
): Promise<{ ok: true; rawBody: string } | { ok: false; response: Response }> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return {
      ok: false,
      response: jsonResponse(
        { ok: false, error: "Content-Type must be application/json" },
        415,
      ),
    };
  }

  const secret = env.CONVEX_CALLBACK_SECRET?.trim();
  if (!secret) {
    return {
      ok: false,
      response: jsonResponse(
        { ok: false, error: "Callback authentication is not configured" },
        500,
      ),
    };
  }

  const rawBody = await request.text();
  const verification = await verifyHmacSignature({
    secret,
    timestamp: request.headers.get(TIMESTAMP_HEADER),
    rawBody,
    signatureHex: request.headers.get(SIGNATURE_HEADER),
  });

  if (!verification.ok) {
    return {
      ok: false,
      response: jsonResponse({ ok: false, error: "Unauthorized" }, 401),
    };
  }

  return { ok: true, rawBody };
}

function parseJsonBody(
  rawBody: string,
): { ok: true; data: unknown } | { ok: false; response: Response } {
  try {
    return { ok: true, data: JSON.parse(rawBody) };
  } catch {
    return {
      ok: false,
      response: jsonResponse({ ok: false, error: "Invalid JSON body" }, 400),
    };
  }
}

const http = httpRouter();

http.route({
  path: "/n8n/overdue-loans",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await verifySignedJsonRequest(request);
    if (!auth.ok) return auth.response;

    const parsedJson = parseJsonBody(auth.rawBody);
    if (!parsedJson.ok) return parsedJson.response;

    const validated = overdueRequestSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return jsonResponse({ ok: false, error: "Invalid request payload" }, 400);
    }

    const asOfDate = validated.data.asOfDate ?? todayUtc(Date.now());
    try {
      const loans = await ctx.runQuery(
        internal.reminders.listOverdueLoansForN8n,
        { asOfDate },
      );
      return jsonResponse({ asOfDate, count: loans.length, loans }, 200);
    } catch (err) {
      if (err instanceof ConvexError) {
        return jsonResponse(
          { ok: false, error: typeof err.data === "string" ? err.data : "Invalid request" },
          400,
        );
      }
      throw err;
    }
  }),
});

http.route({
  path: "/n8n/reminder-log",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const auth = await verifySignedJsonRequest(request);
    if (!auth.ok) return auth.response;

    const parsedJson = parseJsonBody(auth.rawBody);
    if (!parsedJson.ok) return parsedJson.response;

    const validated = reminderLogSchema.safeParse(parsedJson.data);
    if (!validated.success) {
      return jsonResponse({ ok: false, error: "Invalid request payload" }, 400);
    }

    try {
      const result = await ctx.runMutation(
        internal.reminders.recordReminderLog,
        {
          loanId: validated.data.loanId as Id<"loans">,
          reminderDate: validated.data.reminderDate,
          idempotencyKey: validated.data.idempotencyKey,
          channel: validated.data.channel,
          status: validated.data.status,
          summary: validated.data.summary,
        },
      );
      return jsonResponse(result, 200);
    } catch (err) {
      if (err instanceof ConvexError) {
        return jsonResponse(
          { ok: false, error: typeof err.data === "string" ? err.data : "Invalid request" },
          400,
        );
      }
      throw err;
    }
  }),
});

export default http;
