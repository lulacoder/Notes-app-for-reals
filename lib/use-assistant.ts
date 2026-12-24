import { useState } from "react";
import { useMutation } from "convex/react";

import { useToast } from "@/components/ui/toast-notification";
import { api } from "@/convex/_generated/api";
import { describeRequestError } from "@/lib/assistant";
import { openDocumentId } from "@/lib/open-document";

export type Assistant = ReturnType<typeof useAssistant>;

// Conversations are known by their thread, and by a key like "new-1" until their first question
// is sent. Thread IDs have no dash.
const isNew = (key: string) => key.startsWith("new-");
let newConversations = 0;

/**
 * Which conversation is open and what is being asked in each. The dashboard holds this, so it
 * outlives closing the panel, changing its layout, and moving between pages.
 */
export function useAssistant() {
  const { error: showError } = useToast();
  const send = useMutation(api.ai.send);
  const [openKey, setOpenKey] = useState("new-0");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  // Where a question is on its way to.
  const [sendingTo, setSendingTo] = useState<string | null>(null);
  // The thread last asked something, until its answer has ended.
  const [awaiting, setAwaiting] = useState<string | null>(null);
  // How that answer ended, for screen readers.
  const [outcome, setOutcome] = useState("");

  const threadId = isNew(openKey) ? null : openKey;

  function openConversation(key: string) {
    setOpenKey(key);
    setOutcome("");
  }

  /** Opens a new conversation, or the one with a question that was written but never sent. */
  function openNew() {
    const unsent = Object.keys(drafts).find((key) => isNew(key) && drafts[key]);
    openConversation(unsent ?? `new-${++newConversations}`);
  }

  async function ask(question: string) {
    const key = openKey;
    setSendingTo(key);
    setOutcome("");
    setDrafts((current) => ({ ...current, [key]: "" }));
    try {
      const sent = await send({
        threadId: threadId ?? undefined,
        question,
        openId: openDocumentId(window.location.pathname),
        today: new Date().toLocaleDateString("en", { dateStyle: "full" }),
      });
      setAwaiting(sent.threadId);
      // Unless another conversation was opened meanwhile. Anything typed since comes along.
      setOpenKey((current) => (current === key ? sent.threadId : current));
      if (isNew(key)) setDrafts(({ [key]: typed = "", ...others }) => ({ ...others, [sent.threadId]: typed }));
    } catch (error) {
      console.error("Failed to ask the assistant:", error);
      setDrafts((current) => ({ ...current, [key]: current[key] || question }));
      showError("Could not send your question", describeRequestError(error));
    }
    setSendingTo(null);
  }

  /** Call once the answer that was awaited has ended. */
  function endAnswer(result: string) {
    setAwaiting(null);
    setOutcome(result);
  }

  /** Call once a conversation has been deleted. */
  function forget(deleted: string) {
    const next = `new-${++newConversations}`;
    setOpenKey((current) => (current === deleted ? next : current));
    setDrafts(({ [deleted]: _deleted, ...others }) => others);
    setOutcome("");
  }

  return {
    /** The open conversation, or null for one that hasn't started. */
    threadId,
    question: drafts[openKey] ?? "",
    setQuestion: (question: string) => setDrafts((current) => ({ ...current, [openKey]: question })),
    sending: sendingTo !== null,
    sendingHere: sendingTo === openKey,
    awaitingHere: awaiting !== null && awaiting === threadId,
    outcome,
    open: openConversation,
    openNew,
    ask,
    endAnswer,
    forget,
  };
}
