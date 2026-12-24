import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internalQuery } from "./_generated/server";
import { listSummaries } from "./lib/noteSummaries";
import { holdsText, readShapes } from "../lib/canvas/model";
import { decodeEntities, htmlToLines, stripHtmlToText } from "../lib/html-utils";

// What the assistant can look up. These run without the user's session, so every query takes
// the conversation owner's ID from the server and checks each document against it. IDs written
// by the model are plain strings until they are checked here.

const MAX_RESULTS = 8;
// Stop reading documents once they hold this many characters. Even at three bytes each, that is
// well inside the 16 MiB that Convex lets one query read.
const MAX_READ_LENGTH = 4 * 1024 * 1024;
// What a document takes up besides its text.
const DOCUMENT_LENGTH = 500;
const SNIPPET_LENGTH = 300;
// In bytes, so that a part takes similar room in the model's prompt in every script.
const PART_BYTES = 24_000;
const MAX_LISTED = 50;
const MAX_COLUMNS = 200;
const MAX_LISTED_TAGS = 200;
const TITLE_LENGTH = 200;

const NOT_FOUND = { error: "Not found. It may have been deleted. Use an id from a search or list result." };

function day(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

/** The part of the text around the first word of the query found in it. */
export function snippet(text: string, query: string): string {
  const lower = text.toLowerCase();
  const positions = query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 2)
    .map((word) => lower.indexOf(word))
    .filter((position) => position >= 0);
  const start = positions.length ? Math.max(0, Math.min(...positions) - 80) : 0;
  const part = text.slice(start, start + SNIPPET_LENGTH).trim();
  return `${start > 0 ? "…" : ""}${part}${start + SNIPPET_LENGTH < text.length ? "…" : ""}`;
}

// Titles have no length limit of their own.
function clip(title: string): string {
  return title.length > TITLE_LENGTH ? `${title.slice(0, TITLE_LENGTH)}…` : title;
}

/** Counts what a query has read, for documents whose text has no limit of its own. */
function createReader() {
  let left = MAX_READ_LENGTH;
  return {
    /** Counts a document's text, and returns whether there is room for another document. */
    hasRoomAfter(...texts: (string | undefined)[]): boolean {
      left -= texts.reduce((length, text) => length + (text?.length ?? 0), DOCUMENT_LENGTH);
      return left > 0;
    },
  };
}

type Reader = ReturnType<typeof createReader>;

/** The first documents that there is room to read, and whether there are more. */
async function readFirst<T extends { title: string; content?: string }>(
  reader: Reader,
  documents: AsyncIterable<T>,
  limit: number,
): Promise<{ read: T[]; more: boolean }> {
  const read: T[] = [];
  let full = false;
  for await (const document of documents) {
    if (full) return { read, more: true };
    read.push(document);
    full = !reader.hasRoomAfter(document.title, document.content) || read.length >= limit;
  }
  return { read, more: false };
}

/** One part of a long text, with where the next part starts. */
function part(text: string, offset: number) {
  const start = Math.max(0, Math.floor(offset));
  const { read } = new TextEncoder().encodeInto(text.slice(start, start + PART_BYTES), new Uint8Array(PART_BYTES));
  const end = start + read;
  return { text: text.slice(start, end), ...(end < text.length ? { nextOffset: end } : {}) };
}

export const searchNotes = internalQuery({
  args: { userId: v.string(), query: v.string() },
  handler: async (ctx, { userId, query }) => {
    const matches = new Map<string, Doc<"notes">>();
    const reader = createReader();
    let hasRoom = true;
    const searches = [
      ctx.db.query("notes").withSearchIndex("search_title", (q) => q.search("title", query).eq("userId", userId)),
      ctx.db.query("notes").withSearchIndex("search_content", (q) => q.search("content", query).eq("userId", userId)),
    ];
    for (const [index, search] of searches.entries()) {
      // Leave room for notes that only match in their text.
      const limit = index === 0 ? MAX_RESULTS / 2 : MAX_RESULTS;
      for await (const note of search) {
        if (matches.size >= limit || !hasRoom) break;
        hasRoom = reader.hasRoomAfter(note.title, note.content);
        if (!note.isDeleted) matches.set(note._id, note);
      }
    }
    return {
      notes: [...matches.values()].map((note) => ({
        id: note._id,
        title: clip(note.title),
        link: `/notes/${note._id}`,
        updated: day(note.updatedAt),
        snippet: snippet(decodeEntities(stripHtmlToText(note.content)), query),
      })),
    };
  },
});

export const listNotes = internalQuery({
  args: { userId: v.string(), tag: v.optional(v.string()) },
  handler: async (ctx, { userId, tag }) => {
    const tags = await ctx.db
      .query("tags")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    const names = new Map(tags.map((item) => [item._id, clip(item.name)]));
    const wanted = tag?.trim().toLowerCase();
    const notes = (await listSummaries(ctx, userId))
      .map((note) => ({ ...note, tags: (note.tagIds ?? []).flatMap((id) => names.get(id) ?? []) }))
      .filter((note) => !wanted || note.tags.some((name) => name.toLowerCase() === wanted))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return {
      total: notes.length,
      notes: notes.slice(0, MAX_LISTED).map((note) => ({
        id: note._id,
        title: clip(note.title),
        link: `/notes/${note._id}`,
        updated: day(note.updatedAt),
        tags: note.tags,
        preview: decodeEntities(note.preview),
      })),
      allTags: [...names.values()].slice(0, MAX_LISTED_TAGS),
    };
  },
});

export const readNote = internalQuery({
  args: { userId: v.string(), id: v.string(), offset: v.optional(v.number()) },
  handler: async (ctx, { userId, id, offset = 0 }) => {
    const noteId = ctx.db.normalizeId("notes", id);
    const note = noteId && (await ctx.db.get("notes", noteId));
    if (!note || note.userId !== userId || note.isDeleted) return NOT_FOUND;
    return {
      title: clip(note.title),
      link: `/notes/${note._id}`,
      created: day(note.createdAt),
      updated: day(note.updatedAt),
      ...part(htmlToLines(note.content), offset),
    };
  },
});

export const listBoardsAndCanvases = internalQuery({
  args: { userId: v.string() },
  handler: async (ctx, { userId }) => {
    const reader = createReader();
    const boards = await readFirst(
      reader,
      ctx.db
        .query("kanbanBoards")
        .withIndex("by_user_updated", (q) => q.eq("userId", userId))
        .order("desc"),
      MAX_LISTED,
    );
    // Each canvas is read with everything on it.
    const canvases = await readFirst(
      reader,
      ctx.db
        .query("canvases")
        .withIndex("by_user_updated", (q) => q.eq("userId", userId))
        .order("desc"),
      MAX_LISTED,
    );
    return {
      ...(boards.more || canvases.more ? { note: "The user has older boards or canvases that aren't listed." } : {}),
      boards: boards.read
        .filter((board) => !board.isDeleted)
        .map((board) => ({
          id: board._id,
          title: clip(board.title),
          link: `/kanban?board=${board._id}`,
          updated: day(board.updatedAt),
        })),
      canvases: canvases.read
        .filter((canvas) => !canvas.isDeleted)
        .map((canvas) => ({
          id: canvas._id,
          title: clip(canvas.title),
          link: `/canvas/${canvas._id}`,
          updated: day(canvas.updatedAt),
        })),
    };
  },
});

export const readBoard = internalQuery({
  args: { userId: v.string(), id: v.string(), offset: v.optional(v.number()) },
  handler: async (ctx, { userId, id, offset = 0 }) => {
    const boardId = ctx.db.normalizeId("kanbanBoards", id);
    const board = boardId && (await ctx.db.get("kanbanBoards", boardId));
    if (!board || board.userId !== userId || board.isDeleted) return NOT_FOUND;
    const reader = createReader();
    const columns = await readFirst(
      reader,
      ctx.db.query("kanbanColumns").withIndex("by_board_order", (q) => q.eq("boardId", board._id)),
      MAX_COLUMNS,
    );
    const link = `/kanban?board=${board._id}`;
    // A part never holds more characters than bytes, so nothing after this has to be read.
    const end = Math.max(0, Math.floor(offset)) + PART_BYTES;
    let text = "";
    let hasRoom = true;
    for (const column of columns.read) {
      text += `# ${clip(column.title)}\n`;
      const cards = ctx.db.query("kanbanCards").withIndex("by_column_order", (q) => q.eq("columnId", column._id));
      for await (const card of cards) {
        if (text.length > end) return { title: clip(board.title), link, ...part(text, offset) };
        if (!hasRoom) {
          const note = "The rest of this board is too large to read.";
          return { title: clip(board.title), link, ...part(text, offset), note };
        }
        hasRoom = reader.hasRoomAfter(card.title, card.description);
        if (card.isDeleted) continue;
        const due = card.dueDate === undefined ? "" : ` (due ${day(card.dueDate)})`;
        const description = card.description ? decodeEntities(stripHtmlToText(card.description)) : "";
        const start = description.length > SNIPPET_LENGTH ? `${description.slice(0, SNIPPET_LENGTH)}…` : description;
        text += `- ${clip(card.title)}${due} [${link}&card=${card._id}]${start ? `: ${start}` : ""}\n`;
      }
    }
    return { title: clip(board.title), link, ...part(text.trimEnd(), offset) };
  },
});

export const readCard = internalQuery({
  args: { userId: v.string(), id: v.string(), offset: v.optional(v.number()) },
  handler: async (ctx, { userId, id, offset = 0 }) => {
    const cardId = ctx.db.normalizeId("kanbanCards", id);
    const card = cardId && (await ctx.db.get("kanbanCards", cardId));
    if (!card || card.userId !== userId || card.isDeleted) return NOT_FOUND;
    const [board, column] = await Promise.all([
      ctx.db.get("kanbanBoards", card.boardId),
      ctx.db.get("kanbanColumns", card.columnId),
    ]);
    if (!board || board.userId !== userId || board.isDeleted) return NOT_FOUND;
    return {
      title: clip(card.title),
      link: `/kanban?board=${card.boardId}&card=${card._id}`,
      board: clip(board.title),
      column: column && clip(column.title),
      ...(card.dueDate === undefined ? {} : { due: day(card.dueDate) }),
      ...part(htmlToLines(card.description ?? ""), offset),
    };
  },
});

export const readCanvas = internalQuery({
  args: { userId: v.string(), id: v.string(), offset: v.optional(v.number()) },
  handler: async (ctx, { userId, id, offset = 0 }) => {
    const canvasId = ctx.db.normalizeId("canvases", id);
    const canvas = canvasId && (await ctx.db.get("canvases", canvasId));
    if (!canvas || canvas.userId !== userId || canvas.isDeleted) return NOT_FOUND;
    const lines = readShapes(canvas.content).flatMap((shape) => {
      if (shape.type === "noteEmbed") return [`- Note: ${shape.noteTitle} [/notes/${shape.noteId}]`];
      const text = holdsText(shape) ? shape.text?.trim() : "";
      return text ? [`- ${text}`] : [];
    });
    return { title: clip(canvas.title), link: `/canvas/${canvas._id}`, ...part(lines.join("\n"), offset) };
  },
});

/** Names the page the user has open, or null if it isn't theirs. */
export const describePage = internalQuery({
  args: { userId: v.string(), id: v.string() },
  handler: async (ctx, { userId, id }) => {
    const noteId = ctx.db.normalizeId("notes", id);
    const canvasId = ctx.db.normalizeId("canvases", id);
    const boardId = ctx.db.normalizeId("kanbanBoards", id);
    const [kind, page] = noteId
      ? (["note", await ctx.db.get("notes", noteId)] as const)
      : canvasId
        ? (["canvas", await ctx.db.get("canvases", canvasId)] as const)
        : (["board", boardId && (await ctx.db.get("kanbanBoards", boardId))] as const);
    return page && page.userId === userId && !page.isDeleted ? { kind, id, title: clip(page.title) } : null;
  },
});
