import { defineApp } from "convex/server";
import { v } from "convex/values";

// Declared env vars are validated at deploy time. Clerk auth is required;
// n8n integration vars are optional so local dev still works without n8n.
const app = defineApp({
  env: {
    CLERK_FRONTEND_API_URL: v.string(),
    N8N_WEBHOOK_URL: v.optional(v.string()),
    N8N_WEBHOOK_SECRET: v.optional(v.string()),
    CONVEX_CALLBACK_SECRET: v.optional(v.string()),
  },
});

export default app;
