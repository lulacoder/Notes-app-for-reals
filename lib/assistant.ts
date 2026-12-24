import { ConvexError } from "convex/values";
import type { AiError, AiProvider } from "@/convex/lib/aiModels";

export const PROVIDER_NAMES: Record<AiProvider, { product: string; company: string }> = {
  google: { product: "Gemini", company: "Google" },
  anthropic: { product: "Claude", company: "Anthropic" },
};

const REQUEST_ERRORS: Record<string, string> = {
  AI_BUSY: "Wait for the current answer to finish, or stop it first.",
  AI_QUESTION_TOO_LONG: "That question is too long. Keep it under 4,000 characters.",
  AI_KEY_REQUIRED: "Add your own API key in Account to use the assistant.",
  AI_LIMIT_REACHED: "You've used this month's free questions.",
  AI_BUDGET_REACHED: "Free questions are paused until next month.",
  AI_KEY_INVALID: "That key was not accepted. Check that you copied all of it. A new key can take a minute to work.",
  AI_KEYS_UNAVAILABLE: "Adding a key isn't available right now.",
  AI_PROVIDER_UNREACHABLE: "Could not check the key right now. Try again in a minute.",
};

/** Explains why a request to the assistant was turned down. */
export function describeRequestError(error: unknown): string {
  const known = error instanceof ConvexError ? REQUEST_ERRORS[String(error.data)] : undefined;
  return known ?? "Something went wrong. Check your connection and try again.";
}

/** Explains why an answer failed. Only the owner of a key can act on a problem with it. */
export function describeAnswerError(error: AiError, provider: AiProvider | null): string {
  if (error === "refused") return "The assistant couldn't answer that. Try asking it another way.";
  if (provider && error !== "failed") {
    const { company } = PROVIDER_NAMES[provider];
    if (error === "key_rejected") return `${company} no longer accepts your key. Add a new one in Account.`;
    if (error === "out_of_credit") return `Your ${company} account is out of credit.`;
    return `Your ${company} key has reached its limit for now. Wait a little, then try again.`;
  }
  return "The assistant couldn't finish that answer. Try again.";
}

const DOCUMENT_LINK = /^\/(?:(?:notes|canvas)\/[a-z0-9]+|kanban\?board=[a-z0-9]+(?:&card=[a-z0-9]+)?)$/i;

/** Answers may only link to the user's own documents, so text in a note can't send anyone elsewhere. */
export function isDocumentLink(href: string): boolean {
  return DOCUMENT_LINK.test(href);
}

/** The ID of the note, canvas or board that a page shows. */
export function openDocumentId({ pathname, search }: Pick<Location, "pathname" | "search">): string | undefined {
  if (pathname === "/kanban") return new URLSearchParams(search).get("board") ?? undefined;
  return pathname.match(/^\/(?:notes|canvas)\/([a-z0-9]+)$/i)?.[1];
}
