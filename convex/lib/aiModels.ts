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

const LONG_PROMPT_TOKENS = 100_000;

/** Price of one request to the free allowance's model (claude-haiku-5-5), in millionths of a US dollar. */
export function stepCostMicros({ inputTokens = 0, outputTokens = 0 }: StepUsage): number {
  // Dollars per million tokens. Longer prompts cost more. Cached input is counted at full price.
  const [input, output] = inputTokens > LONG_PROMPT_TOKENS ? [0.5, 2.5] : [0.1, 0.5];
  return Math.ceil(inputTokens * input + outputTokens * output);
}
