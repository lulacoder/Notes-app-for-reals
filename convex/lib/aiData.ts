import { components } from "../_generated/api";
import type { MutationCtx } from "../_generated/server";

/** Deletes an account's conversations, provider key and usage. Messages finish deleting in the background. */
export async function removeUserAiData(ctx: MutationCtx, userId: string): Promise<void> {
  const chats = await ctx.db
    .query("aiChats")
    .withIndex("by_user_updated", (q) => q.eq("userId", userId))
    .collect();
  for (const chat of chats) {
    if (chat.runExpiryId) await ctx.scheduler.cancel(chat.runExpiryId);
    await ctx.db.delete("aiChats", chat._id);
  }
  const keys = await ctx.db
    .query("aiKeys")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const key of keys) await ctx.db.delete("aiKeys", key._id);
  const usage = await ctx.db
    .query("aiUsage")
    .withIndex("by_scope_month", (q) => q.eq("scope", userId))
    .collect();
  for (const month of usage) await ctx.db.delete("aiUsage", month._id);
  await ctx.runMutation(components.agent.users.deleteAllForUserIdAsync, { userId });
}
