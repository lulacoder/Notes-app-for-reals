"use client";

import { Fragment, useMemo, type ReactNode } from "react";
import Link from "next/link";
import { marked, type Token, type Tokens } from "marked";

import { isDocumentLink } from "@/lib/assistant";
import { decodeEntities } from "@/lib/html-utils";

interface AssistantMarkdownProps {
  text: string;
  /** Called when a link to a document is followed. */
  onNavigate?: () => void;
}

/**
 * Shows an answer's Markdown as React elements. Answers can repeat text from notes, so HTML shows
 * as plain text, images never load, and only links to the user's own documents can be followed.
 */
export function AssistantMarkdown({ text, onNavigate }: AssistantMarkdownProps) {
  const tokens = useMemo(() => parse(text), [text]);
  return (
    <div className="space-y-2.5 text-sm leading-relaxed wrap-anywhere">
      {tokens ? renderTokens(tokens, { onNavigate, depth: 0 }) : <p className="whitespace-pre-wrap">{text}</p>}
    </div>
  );
}

interface RenderContext {
  onNavigate?: () => void;
  depth: number;
}

// Far more than any real answer nests. Beyond it, text shows as it was written.
const MAX_DEPTH = 24;

/** Null for text so deeply nested that it can't be parsed. */
function parse(text: string): Token[] | null {
  try {
    return marked.lexer(text);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

function renderTokens(tokens: Token[] | undefined, context: RenderContext): ReactNode {
  const inner = { ...context, depth: context.depth + 1 };
  return tokens?.map((token, index) => (
    <Fragment key={index}>{context.depth > MAX_DEPTH ? token.raw : renderToken(token, inner)}</Fragment>
  ));
}

function renderToken(token: Token, context: RenderContext): ReactNode {
  const children = () => renderTokens("tokens" in token ? token.tokens : undefined, context);
  switch (token.type) {
    case "space":
    case "def":
      return null;
    case "heading":
      return <p className="pt-1 font-semibold">{children()}</p>;
    case "paragraph":
      return <p>{children()}</p>;
    case "strong":
      return <strong className="font-semibold">{children()}</strong>;
    case "em":
      return <em>{children()}</em>;
    case "del":
      return <del>{children()}</del>;
    case "br":
      return <br />;
    case "hr":
      return <hr />;
    case "blockquote":
      return <blockquote className="space-y-2 border-l-2 pl-3 text-muted-foreground">{children()}</blockquote>;
    case "codespan":
      return <code className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">{token.text}</code>;
    case "code":
      return (
        <pre className="overflow-x-auto rounded-lg bg-muted p-3 font-mono text-xs">
          <code>{token.text}</code>
        </pre>
      );
    case "list":
      return renderList(token as Tokens.List, context);
    case "table":
      return renderTable(token as Tokens.Table, context);
    case "link":
      return isDocumentLink(token.href) ? (
        <Link
          href={token.href}
          scroll={false}
          onClick={context.onNavigate}
          className="font-medium text-primary underline decoration-primary/40 underline-offset-3 hover:decoration-primary"
        >
          {children()}
        </Link>
      ) : (
        <>
          {children()}
          {token.text !== token.href && ` (${token.href})`}
        </>
      );
    case "image":
      return token.text || null;
    case "text":
      return "tokens" in token && token.tokens ? children() : decodeEntities(token.text);
    default:
      return "text" in token ? String(token.text) : token.raw;
  }
}

function renderList(list: Tokens.List, context: RenderContext) {
  const items = list.items.map((item, index) => (
    <li key={index} className="pl-0.5 [&>p]:inline">
      {item.task && (item.checked ? "☑ " : "☐ ")}
      {renderTokens(
        item.tokens.filter((token) => token.type !== "checkbox"),
        context,
      )}
    </li>
  ));
  return list.ordered ? (
    <ol start={list.start || 1} className="list-decimal space-y-1 pl-5">
      {items}
    </ol>
  ) : (
    <ul className="list-disc space-y-1 pl-5">{items}</ul>
  );
}

function renderTable(table: Tokens.Table, context: RenderContext) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr>
            {table.header.map((cell, index) => (
              <th key={index} className="border-b px-2 py-1.5 font-medium">
                {renderTokens(cell.tokens, context)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {table.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((cell, index) => (
                <td key={index} className="border-b px-2 py-1.5 align-top">
                  {renderTokens(cell.tokens, context)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
