import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { getCurrentUser, requireAdmin, requireIdentity } from "./lib/auth";
import { vRole } from "./lib/constants";

const MAX_DISPLAY_NAME = 60;

export const ensureCurrentUser = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await requireIdentity(ctx);
    const nameCandidate =
      identity.name?.trim() ||
      identity.nickname?.trim() ||
      identity.givenName?.trim() ||
      identity.email?.split("@")[0]?.trim() ||
      "Neighbor";
    const displayName = nameCandidate.slice(0, MAX_DISPLAY_NAME);
    const email = identity.email ?? undefined;
    const now = Date.now();

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_user_id", (q) => q.eq("clerkUserId", identity.subject))
      .unique();

    if (existing !== null) {
      // Profile fields only; role and trust flags are never changed here.
      if (existing.displayName !== displayName || existing.email !== email) {
        await ctx.db.patch("users", existing._id, {
          displayName,
          email,
          updatedAt: now,
        });
      }
      return existing._id;
    }

    return await ctx.db.insert("users", {
      clerkUserId: identity.subject,
      displayName,
      email,
      role: "user",
      isTrustedLender: false,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    if (user === null) {
      return null;
    }
    return {
      _id: user._id,
      displayName: user.displayName,
      role: user.role,
      isTrustedLender: user.isTrustedLender,
    };
  },
});

// Out-of-band role management: callable only from the Convex dashboard or
// `npx convex run users:setRole`, never from a browser.
export const setRole = internalMutation({
  args: {
    email: v.optional(v.string()),
    clerkUserId: v.optional(v.string()),
    role: vRole,
  },
  handler: async (ctx, args) => {
    if ((args.email === undefined) === (args.clerkUserId === undefined)) {
      throw new ConvexError("Provide exactly one of email or clerkUserId");
    }
    const user =
      args.clerkUserId !== undefined
        ? await ctx.db
            .query("users")
            .withIndex("by_clerk_user_id", (q) =>
              q.eq("clerkUserId", args.clerkUserId!),
            )
            .unique()
        : await ctx.db
            .query("users")
            .withIndex("by_email", (q) => q.eq("email", args.email!))
            .first();
    if (user === null) {
      throw new ConvexError("User not found (have they signed in once?)");
    }
    await ctx.db.patch("users", user._id, {
      role: args.role,
      updatedAt: Date.now(),
    });
    return { userId: user._id, role: args.role };
  },
});

export const setTrustedLender = mutation({
  args: { userId: v.id("users"), isTrustedLender: v.boolean() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx);
    const target = await ctx.db.get("users", args.userId);
    if (target === null) {
      throw new ConvexError("User not found");
    }
    await ctx.db.patch("users", args.userId, {
      isTrustedLender: args.isTrustedLender,
      updatedAt: Date.now(),
    });
  },
});

export const listUsersForAdmin = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    const users = await ctx.db.query("users").order("desc").take(500);
    return users.map((u) => ({
      _id: u._id,
      displayName: u.displayName,
      role: u.role,
      isTrustedLender: u.isTrustedLender,
    }));
  },
});
