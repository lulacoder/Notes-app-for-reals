"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUIMessages } from "@convex-dev/agent/react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ArrowUp, Check, History, Plus, Sparkles, Square, Trash2, X } from "lucide-react";

import { api } from "@/convex/_generated/api";
import { AssistantMessage, Thinking } from "@/components/assistant/AssistantMessage";
import { DialogHotkeysScope } from "@/components/DialogHotkeysScope";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/components/ui/toast-notification";
import { describeAnswerError, describeRequestError, openDocumentId, PROVIDER_NAMES } from "@/lib/assistant";
import { useMediaQuery } from "@/lib/use-media-query";
import { cn } from "@/lib/utils";

export type AssistantStatus = NonNullable<FunctionReturnType<typeof api.ai.status>>;

interface AssistantPanelProps {
  status: AssistantStatus;
  /** The conversation shown, or null for a new one. */
  threadId: string | null;
  onThreadChange: (threadId: string | null) => void;
  onClose: () => void;
}

const MAX_QUESTION_LENGTH = 4000;
// Within this distance of the end, new text keeps the end in view.
const FOLLOW_DISTANCE = 80;

/** The assistant, beside the page on wide screens and over it on narrower ones. */
export function AssistantPanel(props: AssistantPanelProps) {
  const isWide = useMediaQuery("(min-width: 1024px)");
  if (isWide) {
    return (
      <aside aria-label="Assistant" className="flex w-96 shrink-0 flex-col border-l bg-background">
        <Conversation {...props} />
      </aside>
    );
  }
  return (
    <Dialog open onOpenChange={(open) => !open && props.onClose()}>
      <DialogContent
        showCloseButton={false}
        aria-describedby={undefined}
        className="top-0 right-0 left-auto flex h-dvh w-[min(26rem,100vw)] max-w-none translate-x-0 translate-y-0 flex-col gap-0 rounded-none border-0 border-l p-0 pb-[env(safe-area-inset-bottom)] data-[state=open]:zoom-in-100 sm:max-w-none"
      >
        <DialogTitle className="sr-only">Assistant</DialogTitle>
        <DialogHotkeysScope name="assistant">
          <Conversation {...props} onNavigate={props.onClose} />
        </DialogHotkeysScope>
      </DialogContent>
    </Dialog>
  );
}

function Conversation({
  status,
  threadId,
  onThreadChange,
  onClose,
  onNavigate,
}: AssistantPanelProps & { onNavigate?: () => void }) {
  const { error: showError } = useToast();
  const chats = useQuery(api.ai.listChats);
  const chat = chats?.find((item) => item.threadId === threadId);
  const messages = useUIMessages(api.ai.listMessages, threadId ? { threadId } : "skip", {
    initialNumItems: 30,
    stream: true,
  });
  const send = useMutation(api.ai.send);
  const stop = useMutation(api.ai.stop);
  const deleteChat = useMutation(api.ai.deleteChat);
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const following = useRef(true);

  const running = sending || chat?.running === true;
  const blocked = blockedReason(status);
  const last = messages.results.at(-1);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, [threadId]);

  // Answers grow as they stream, so follow their size and not just new messages.
  useEffect(() => {
    const scroller = scrollRef.current;
    const content = scroller?.firstElementChild;
    if (!scroller || !content || !window.ResizeObserver) return;
    const observer = new ResizeObserver(() => {
      if (following.current) scroller.scrollTop = scroller.scrollHeight;
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, []);

  function handleScroll() {
    const scroller = scrollRef.current;
    if (!scroller) return;
    following.current = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < FOLLOW_DISTANCE;
  }

  async function ask(text: string) {
    const asked = text.trim();
    if (!asked || running || blocked) return;
    following.current = true;
    setSending(true);
    setQuestion("");
    try {
      const sent = await send({
        threadId: threadId ?? undefined,
        question: asked,
        openId: openDocumentId(window.location),
        today: new Date().toLocaleDateString("en", { dateStyle: "full" }),
      });
      onThreadChange(sent.threadId);
    } catch (error) {
      console.error("Failed to ask the assistant:", error);
      setQuestion(asked);
      showError("Could not send your question", describeRequestError(error));
    }
    setSending(false);
  }

  async function handleStop() {
    if (!threadId) return;
    try {
      await stop({ threadId });
    } catch (error) {
      console.error("Failed to stop the assistant:", error);
      showError("Could not stop the answer", describeRequestError(error));
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteChat({ threadId: id });
      if (id === threadId) onThreadChange(null);
    } catch (error) {
      console.error("Failed to delete the conversation:", error);
      showError("Could not delete the conversation", describeRequestError(error));
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void ask(question);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter also confirms text from an input method editor, such as for Amharic or Japanese.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void ask(question);
  }

  return (
    <>
      <div className="flex h-12 shrink-0 items-center gap-1 border-b pr-2 pl-4">
        <h2 className="mr-auto truncate text-sm font-medium">{chat?.title ?? "Assistant"}</h2>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="New conversation"
          disabled={!threadId}
          onClick={() => onThreadChange(null)}
        >
          <Plus />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Past conversations" disabled={!chats?.length}>
              <History />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-80 w-72 overflow-y-auto">
            {chats?.map((item) => (
              <div key={item.threadId} className="flex items-center gap-1">
                <DropdownMenuItem className="min-w-0 flex-1" onSelect={() => onThreadChange(item.threadId)}>
                  <span className="truncate">{item.title}</span>
                  {item.threadId === threadId && <Check className="ml-auto size-4 shrink-0" />}
                </DropdownMenuItem>
                <DropdownMenuItem
                  aria-label={`Delete ${item.title}`}
                  className="shrink-0 text-muted-foreground"
                  onSelect={() => void handleDelete(item.threadId)}
                >
                  <Trash2 className="size-4" />
                </DropdownMenuItem>
              </div>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant="ghost" size="icon-sm" aria-label="Close assistant" onClick={onClose}>
          <X />
        </Button>
      </div>

      <div ref={scrollRef} onScroll={handleScroll} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="space-y-5 p-4">
          {!threadId && !sending && (
            <Welcome status={status} disabled={blocked !== null} onAsk={(text) => void ask(text)} />
          )}
          {messages.status === "CanLoadMore" && (
            <Button variant="ghost" size="sm" className="w-full" onClick={() => messages.loadMore(30)}>
              Show earlier messages
            </Button>
          )}
          {messages.results.map((message) => (
            <AssistantMessage key={message.key} message={message} onNavigate={onNavigate} />
          ))}
          {running && last?.role !== "assistant" && <Thinking />}
          {chat?.error && !running && (
            <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
              {describeAnswerError(chat.error, status.key?.provider ?? null)}
            </p>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="shrink-0 space-y-2 border-t p-3">
        {blocked && (
          <p className="text-sm">
            {blocked}{" "}
            {status.canAddKey && (
              <Link
                href="/account#assistant"
                onClick={onNavigate}
                className="font-medium text-primary underline underline-offset-3"
              >
                Add your own key
              </Link>
            )}
          </p>
        )}
        <div className="flex items-end gap-2 rounded-xl border bg-card p-2 focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
          <textarea
            ref={inputRef}
            aria-label="Ask about your notes"
            placeholder="Ask about your notes"
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={MAX_QUESTION_LENGTH}
            disabled={blocked !== null}
            rows={1}
            className="field-sizing-content max-h-40 min-h-8 flex-1 resize-none bg-transparent px-1.5 py-1.5 text-base outline-none focus-visible:ring-0! sm:text-sm"
          />
          {running ? (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Stop"
              disabled={sending}
              onClick={() => void handleStop()}
            >
              <Square className="size-3 fill-current" />
            </Button>
          ) : (
            <Button type="submit" size="icon-sm" aria-label="Send" disabled={!question.trim() || blocked !== null}>
              <ArrowUp />
            </Button>
          )}
        </div>
        <p className="px-1 text-xs text-muted-foreground">
          {status.key
            ? `Using your ${PROVIDER_NAMES[status.key.provider].product} key.`
            : status.free && !blocked
              ? `${status.free.remaining} of ${status.free.limit} free questions left this month.`
              : null}{" "}
          Answers can be wrong.
        </p>
      </form>
    </>
  );
}

/** Why nothing can be asked right now, or null when it can. */
function blockedReason({ key, free }: AssistantStatus): string | null {
  if (key) return null;
  if (!free) return "The assistant needs an API key.";
  if (free.remaining === 0) return "You've used this month's free questions.";
  return free.paused ? "Free questions are paused until next month." : null;
}

const PAGE_SUGGESTIONS: [path: RegExp, suggestion: string][] = [
  [/^\/notes\/./, "Summarize this note"],
  [/^\/canvas\/./, "Summarize this canvas"],
  [/^\/kanban/, "What's due soon on my boards?"],
];

function Welcome({
  status,
  disabled,
  onAsk,
}: {
  status: AssistantStatus;
  disabled: boolean;
  onAsk: (question: string) => void;
}) {
  const pathname = usePathname();
  const provider = PROVIDER_NAMES[status.key?.provider ?? "anthropic"].company;
  const suggestions = [
    ...PAGE_SUGGESTIONS.filter(([path]) => path.test(pathname)).map(([, suggestion]) => suggestion),
    "What have I been working on lately?",
    "Find unfinished to-dos in my notes",
  ];
  return (
    <div className="space-y-5 pt-6">
      <Sparkles className="size-6 text-primary" aria-hidden />
      <div className="space-y-2">
        <p className="text-lg font-medium tracking-tight">Ask about anything you’ve written</p>
        <p className="text-sm text-muted-foreground">
          The assistant searches your notes, boards and canvases, and links to what it used. It can’t change anything.
        </p>
      </div>
      <ul className="space-y-2">
        {suggestions.map((suggestion) => (
          <li key={suggestion}>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onAsk(suggestion)}
              className={cn(
                "w-full rounded-lg border px-3 py-2.5 text-left text-sm transition-colors",
                disabled ? "opacity-50" : "hover:bg-accent",
              )}
            >
              {suggestion}
            </button>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Your questions, and the documents it reads to answer them, are sent to {provider}.
      </p>
    </div>
  );
}
