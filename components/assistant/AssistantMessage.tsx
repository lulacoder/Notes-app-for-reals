"use client";

import Link from "next/link";
import type { UIMessage } from "@convex-dev/agent";
import { useSmoothText } from "@convex-dev/agent/react";
import { FileText, LayoutDashboard, Layers, List, Search, type LucideIcon } from "lucide-react";
import { z } from "zod";

import { AssistantMarkdown } from "@/components/assistant/AssistantMarkdown";
import { isDocumentLink } from "@/lib/assistant";

interface AssistantMessageProps {
  message: UIMessage;
  onNavigate?: () => void;
}

export function AssistantMessage({ message, onNavigate }: AssistantMessageProps) {
  if (message.role === "user") {
    return (
      <div className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-muted px-3.5 py-2 text-sm whitespace-pre-wrap wrap-anywhere">
        {message.text}
      </div>
    );
  }
  return <Answer message={message} onNavigate={onNavigate} />;
}

function Answer({ message, onNavigate }: AssistantMessageProps) {
  const streaming = message.status === "streaming" || message.status === "pending";
  const [text] = useSmoothText(message.text, { startStreaming: message.status === "streaming" });
  const lookups = message.parts.flatMap((part, index) => {
    const lookup = describeLookup(part);
    return lookup ? [{ ...lookup, key: index }] : [];
  });

  return (
    <div className="space-y-3">
      {lookups.length > 0 && (
        <ul aria-label="What the assistant looked at" className="space-y-1.5">
          {lookups.map(({ key, icon: Icon, label, title, link }) => (
            <li key={key} className="flex items-center gap-2 text-xs text-muted-foreground">
              <Icon className="size-3.5 shrink-0" aria-hidden />
              <span className="truncate">
                {label}{" "}
                {title && link && isDocumentLink(link) ? (
                  <Link
                    href={link}
                    scroll={false}
                    onClick={onNavigate}
                    className="text-foreground underline-offset-3 hover:underline"
                  >
                    {title}
                  </Link>
                ) : (
                  title
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {text && <AssistantMarkdown text={text} onNavigate={onNavigate} />}
      {streaming && !text && <Thinking />}
    </div>
  );
}

export function Thinking() {
  return (
    <p role="status" className="animate-pulse text-sm text-muted-foreground motion-reduce:animate-none">
      Thinking…
    </p>
  );
}

const lookupPart = z.object({
  type: z.string(),
  input: z.object({ query: z.string(), tag: z.string() }).partial().optional().catch(undefined),
  output: z.object({ title: z.string(), link: z.string() }).partial().optional().catch(undefined),
});

const LOOKUPS: Record<string, { icon: LucideIcon; label: string; unnamed?: string }> = {
  "tool-list_notes": { icon: List, label: "Looked through your notes" },
  "tool-list_boards_and_canvases": { icon: List, label: "Looked through your boards and canvases" },
  "tool-read_note": { icon: FileText, label: "Read", unnamed: "a note" },
  "tool-read_board": { icon: LayoutDashboard, label: "Read", unnamed: "a board" },
  "tool-read_card": { icon: LayoutDashboard, label: "Read", unnamed: "a card" },
  "tool-read_canvas": { icon: Layers, label: "Read", unnamed: "a canvas" },
};

function describeLookup(value: UIMessage["parts"][number]) {
  const part = lookupPart.safeParse(value).data;
  if (!part) return null;
  if (part.type === "tool-search_notes") {
    return { icon: Search, label: "Searched notes for", title: `“${part.input?.query ?? "…"}”`, link: undefined };
  }
  const lookup = LOOKUPS[part.type];
  if (!lookup) return null;
  const tagged = part.type === "tool-list_notes" && part.input?.tag;
  return {
    icon: lookup.icon,
    label: tagged ? `Looked through notes tagged ${tagged}` : lookup.label,
    title: part.output?.title ?? lookup.unnamed,
    link: part.output?.link,
  };
}
