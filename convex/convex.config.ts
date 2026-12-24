import { defineApp } from "convex/server";
import { v } from "convex/values";

// Declared env vars are validated at deploy time, so a missing value fails the
// push instead of silently disabling auth.
const app = defineApp({
  env: {
    CLERK_FRONTEND_API_URL: v.string(),
  },
});

export default app;
