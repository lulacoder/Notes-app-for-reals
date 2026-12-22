import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { backfillNextPage } from "./lib/noteSummaries";

export const continueBackfill = internalMutation({
  args: { userId: v.string() },
  handler: async (ctx, { userId }): Promise<null> => {
    // The account may have been deleted since this was scheduled.
    const state = await ctx.db
      .query("noteSummaryBackfills")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .unique();
    if (state) await backfillNextPage(ctx, userId);
    return null;
  },
});

// Summarizes every account's notes now instead of on its next write. Safe to run again:
//   npx convex run noteSummaries:backfillAllAccounts
export const backfillAllAccounts = internalMutation({
  args: { afterUserId: v.optional(v.string()) },
  handler: async (ctx, { afterUserId = "" }): Promise<null> => {
    // One account per transaction. The index skips to the next account's first note.
    const note = await ctx.db
      .query("notes")
      .withIndex("by_user", (q) => q.gt("userId", afterUserId))
      .first();
    if (!note) return null;
    await backfillNextPage(ctx, note.userId);
    await ctx.scheduler.runAfter(0, internal.noteSummaries.backfillAllAccounts, { afterUserId: note.userId });
    return null;
  },
});
