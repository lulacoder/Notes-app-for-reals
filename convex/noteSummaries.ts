import { v } from "convex/values";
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
