import { maxInputTokens, stepCostMicros } from "./aiModels";
import { RESERVED_MICROS } from "./aiUsage";

export const MAX_OUTPUT_TOKENS = 8000;

// The tools' descriptions, which are part of every request but not of its messages.
const TOOL_TOKENS = 6000;
// What wraps the messages that one step adds.
const STEP_TOKENS = 1000;
// Below this there is no room for a useful lookup.
const MIN_LOOKUP_BYTES = 3000;
const MAX_LOOKUPS = 40;

export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

interface StepUsage {
  inputTokens?: number;
  outputTokens?: number;
}

/** Limits what one answer looks up, and adds up what its requests cost. */
export interface Allowance {
  /** Call before each request. Returns whether it has to be the last one. */
  startStep: (instructions: string, messages: { role: string }[]) => boolean;
  /** Call after each request, with what the provider counted. */
  endStep: (usage: StepUsage) => void;
  /** Call when the provider turned the request down, which costs nothing. */
  dropStep: () => void;
  /** Runs a lookup, unless there is no room for its result. */
  lookUp: <T>(query: () => Promise<T>) => Promise<T | { error: string }>;
  /** What the answer cost. A request whose usage never came counts as the most it can have cost. */
  costMicros: () => number;
}

/**
 * For free answers, `lookupBytes` is null. What they can look up then depends on what is left of
 * the cost held for them: a request may only use tools if the last request still fits after it,
 * with everything the tools return. This never guesses how text becomes tokens. A text has at most
 * as many tokens as bytes, and the provider's count replaces that once it is known.
 */
export function createAllowance(lookupBytes: number | null): Allowance {
  let costMicros = 0;
  let pendingMicros = 0;
  // The size of the conversation up to the last answer, as counted by the provider.
  let countedTokens: number | null = null;
  let left = lookupBytes ?? 0;
  let lookups = 0;

  return {
    startStep(instructions, messages) {
      costMicros += pendingMicros;
      const added = countedTokens === null ? messages : messages.slice(messages.findLastIndex(isAnswer) + 1);
      const inputTokens =
        byteLength(JSON.stringify(added)) + STEP_TOKENS + (countedTokens ?? byteLength(instructions) + TOOL_TOKENS);
      countedTokens = null;
      pendingMicros = stepCostMicros({ inputTokens, outputTokens: MAX_OUTPUT_TOKENS });
      if (lookupBytes !== null) return left < MIN_LOOKUP_BYTES;
      const largestLast = maxInputTokens(RESERVED_MICROS - costMicros - pendingMicros, MAX_OUTPUT_TOKENS);
      // This request's output is sent back, and an error about a lookup can repeat its input.
      left = largestLast - inputTokens - 2 * MAX_OUTPUT_TOKENS - STEP_TOKENS;
      return left < MIN_LOOKUP_BYTES;
    },
    endStep({ inputTokens, outputTokens }) {
      if (inputTokens === undefined || outputTokens === undefined) return;
      costMicros += stepCostMicros({ inputTokens, outputTokens });
      pendingMicros = 0;
      countedTokens = inputTokens + outputTokens;
    },
    dropStep() {
      pendingMicros = 0;
    },
    async lookUp(query) {
      lookups += 1;
      if (left < MIN_LOOKUP_BYTES || lookups > MAX_LOOKUPS) {
        return { error: "Nothing more can be read right now. Answer with what you have, and say what you left out." };
      }
      const result = await query();
      const bytes = byteLength(JSON.stringify(result));
      // Lookups can run side by side, so this counts what the others used in the meantime.
      if (bytes > left)
        return { error: "There is no room left for this. Read less at once, or say what you left out." };
      left -= bytes;
      return result;
    },
    costMicros: () => costMicros + pendingMicros,
  };
}

function isAnswer({ role }: { role: string }): boolean {
  return role === "assistant";
}
