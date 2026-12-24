import { v, type Infer } from "convex/values";

export const aiProvider = v.union(v.literal("anthropic"), v.literal("google"));
export type AiProvider = Infer<typeof aiProvider>;

export const aiError = v.union(
  v.literal("key_rejected"),
  v.literal("out_of_credit"),
  v.literal("rate_limited"),
  v.literal("refused"),
  v.literal("failed"),
);
export type AiError = Infer<typeof aiError>;

export const AI_MODELS: Record<AiProvider, string> = {
  anthropic: "claude-haiku-5-5",
  google: "gemini-3.8-flash",
};

interface StepUsage {
  inputTokens?: number;
  outputTokens?: number;
}

// Prices of the free allowance's model (claude-haiku-5-5), in dollars per million tokens, which is
// also millionths of a dollar per token. Longer prompts cost more. Cached input counts at full price.
const LONG_PROMPT_TOKENS = 100_000;
const PRICE = { input: 0.1, output: 0.5 };
const LONG_PROMPT_PRICE = { input: 0.5, output: 2.5 };

/** What one request to the free allowance's model costs, in millionths of a US dollar. */
export function stepCostMicros({ inputTokens = 0, outputTokens = 0 }: StepUsage): number {
  const price = inputTokens > LONG_PROMPT_TOKENS ? LONG_PROMPT_PRICE : PRICE;
  return Math.ceil(inputTokens * price.input + outputTokens * price.output);
}

/** The largest prompt a request can have for this cost, without becoming a long one. */
export function maxInputTokens(costMicros: number, outputTokens: number): number {
  return Math.min(LONG_PROMPT_TOKENS, Math.floor((costMicros - outputTokens * PRICE.output) / PRICE.input));
}
