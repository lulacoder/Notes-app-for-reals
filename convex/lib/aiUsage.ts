import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { aiSettings } from "./aiSettings";

const APP = "app";

// Held against the app's budget while an answer is written, then replaced by its real cost.
// convex/lib/aiAllowance.ts keeps every answer within it.
export const RESERVED_MICROS = 60_000;

export function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

function findUsage(ctx: QueryCtx | MutationCtx, scope: string, month: string) {
  return ctx.db
    .query("aiUsage")
    .withIndex("by_scope_month", (q) => q.eq("scope", scope).eq("month", month))
    .unique();
}

export async function freeAllowance(ctx: QueryCtx | MutationCtx, userId: string) {
  const { anthropicKey, freeQuestions, budgetMicros } = aiSettings();
  if (!anthropicKey || freeQuestions === 0) return null;
  const month = currentMonth();
  const [user, app] = await Promise.all([findUsage(ctx, userId, month), findUsage(ctx, APP, month)]);
  return {
    limit: freeQuestions,
    remaining: Math.max(0, freeQuestions - (user?.questions ?? 0)),
    // The whole app has spent its budget for the month.
    paused: (app?.costMicros ?? 0) + RESERVED_MICROS > budgetMicros,
  };
}

/** Takes one question from the user's allowance and holds its cost. Returns the month to settle. */
export async function reserveFreeQuestion(ctx: MutationCtx, userId: string): Promise<string> {
  const allowance = await freeAllowance(ctx, userId);
  if (!allowance) throw new ConvexError("AI_KEY_REQUIRED");
  if (allowance.remaining === 0) throw new ConvexError("AI_LIMIT_REACHED");
  if (allowance.paused) throw new ConvexError("AI_BUDGET_REACHED");
  const month = currentMonth();
  for (const scope of [userId, APP]) {
    const usage = await findUsage(ctx, scope, month);
    if (usage) {
      await ctx.db.patch("aiUsage", usage._id, {
        questions: usage.questions + 1,
        costMicros: usage.costMicros + RESERVED_MICROS,
      });
    } else {
      await ctx.db.insert("aiUsage", { scope, month, questions: 1, costMicros: RESERVED_MICROS });
    }
  }
  return month;
}

/** Replaces the held cost with the real one, and gives the question back if it was never answered. */
export async function settleFreeQuestion(
  ctx: MutationCtx,
  userId: string,
  { month, costMicros, refund }: { month: string; costMicros: number; refund: boolean },
): Promise<void> {
  for (const scope of [userId, APP]) {
    const usage = await findUsage(ctx, scope, month);
    // An account deleted while its answer was written has no usage to settle.
    if (!usage) continue;
    await ctx.db.patch("aiUsage", usage._id, {
      questions: Math.max(0, usage.questions - (refund ? 1 : 0)),
      costMicros: Math.max(0, usage.costMicros + costMicros - RESERVED_MICROS),
    });
  }
}
