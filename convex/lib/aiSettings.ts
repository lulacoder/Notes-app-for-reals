const DEFAULT_FREE_QUESTIONS = 30;
const DEFAULT_MONTHLY_BUDGET_USD = 10;

function numberOr(value: string | undefined, fallback: number): number {
  const parsed = value?.trim() ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

// Set on the Convex deployment. Like convex/auth.ts, this reads process.env until
// codegen is upgraded with declared variables.
export function aiSettings() {
  // eslint-disable-next-line @convex-dev/no-process-env
  const { ANTHROPIC_API_KEY, AI_KEY_SECRET, AI_FREE_QUESTIONS_PER_MONTH, AI_MONTHLY_BUDGET_USD } = process.env;
  return {
    /** Pays for the free allowance. Without it, only people with their own key can ask. */
    anthropicKey: ANTHROPIC_API_KEY || null,
    /** Encrypts people's own keys. Without it, nobody can add one. */
    keySecret: AI_KEY_SECRET || null,
    freeQuestions: numberOr(AI_FREE_QUESTIONS_PER_MONTH, DEFAULT_FREE_QUESTIONS),
    budgetMicros: numberOr(AI_MONTHLY_BUDGET_USD, DEFAULT_MONTHLY_BUDGET_USD) * 1_000_000,
  };
}
