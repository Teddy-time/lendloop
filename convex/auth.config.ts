import { AuthConfig } from "convex/server";
import { env } from "./_generated/server";

export default {
  providers: [
    {
      domain: env.CLERK_FRONTEND_API_URL,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
