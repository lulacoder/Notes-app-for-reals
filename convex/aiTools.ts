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
// Stop reading matches once this much note text has been read.
const MAX_SEARCH_LENGTH = 4 * 1024 * 1024;
const SNIPPET_LENGTH = 300;
const PART_LENGTH = 24_000;
const MAX_LISTED = 50;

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

/** One part of a long text, with where the next part starts. */
function part(text: string, offset: number) {
  const start = Math.max(0, Math.floor(offset));
  const end = start + PART_LENGTH;
  return { text: text.slice(start, end), ...(end < text.length ? { nextOffset: end } : {}) };
}

export const searchNotes = internalQuery({
  args: { userId: v.string(), query: v.string() },
  handler: async (ctx, { userId, query }) => {
    const matches = new Map<string, Doc<"notes">>();
    let length = 0;
    const searches = [
      ctx.db.query("notes").withSearchIndex("search_title", (q) => q.search("title", query).eq("userId", userId)),
      ctx.db.query("notes").withSearchIndex("search_content", (q) => q.search("content", query).eq("userId", userId)),
    ];
    for (const [index, search] of searches.entries()) {
      // Leave room for notes that only match in their text.
      const limit = index === 0 ? MAX_RESULTS / 2 : MAX_RESULTS;
      for await (const note of search) {
        if (matches.size >= limit || length >= MAX_SEARCH_LENGTH) break;
        length += note.content.length;
        if (!note.isDeleted) matches.set(note._id, note);
      }
    }
    return {
      notes: [...matches.values()].map((note) => ({
        id: note._id,
        title: note.title,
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
    const names = new Map(tags.map((item) => [item._id, item.name]));
    const wanted = tag?.trim().toLowerCase();
    const notes = (await listSummaries(ctx, userId))
      .map((note) => ({ ...note, tags: (note.tagIds ?? []).flatMap((id) => names.get(id) ?? []) }))
      .filter((note) => !wanted || note.tags.some((name) => name.toLowerCase() === wanted))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return {
      total: notes.length,
      notes: notes.slice(0, MAX_LISTED).map((note) => ({
        id: note._id,
        title: note.title,
        link: `/notes/${note._id}`,
        updated: day(note.updatedAt),
        tags: note.tags,
        preview: decodeEntities(note.preview),
      })),
      allTags: [...names.values()],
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
      title: note.title,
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
    const [boards, canvases] = await Promise.all([
      ctx.db
        .query("kanbanBoards")
        .withIndex("by_user_updated", (q) => q.eq("userId", userId))
        .order("desc")
        .take(MAX_LISTED),
      ctx.db
        .query("canvases")
        .withIndex("by_user_updated", (q) => q.eq("userId", userId))
        .order("desc")
        .take(MAX_LISTED),
    ]);
    return {
      boards: boards
        .filter((board) => !board.isDeleted)
        .map((board) => ({
          id: board._id,
          title: board.title,
          link: `/kanban?board=${board._id}`,
          updated: day(board.updatedAt),
        })),
      canvases: canvases
        .filter((canvas) => !canvas.isDeleted)
        .map((canvas) => ({
          id: canvas._id,
          title: canvas.title,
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
    const [columns, cards] = await Promise.all([
      ctx.db
        .query("kanbanColumns")
        .withIndex("by_board_order", (q) => q.eq("boardId", board._id))
        .collect(),
      ctx.db
        .query("kanbanCards")
        .withIndex("by_board", (q) => q.eq("boardId", board._id))
        .collect(),
    ]);
    const lines = columns.flatMap((column) => [
      `# ${column.title}`,
      ...cards
        .filter((card) => card.columnId === column._id && !card.isDeleted)
        .sort((a, b) => a.order - b.order)
        .map((card) => {
          const description = card.description ? decodeEntities(stripHtmlToText(card.description)) : "";
          const due = card.dueDate === undefined ? "" : ` (due ${day(card.dueDate)})`;
          const link = `/kanban?board=${board._id}&card=${card._id}`;
          return `- ${card.title}${due} [${link}]${description ? `: ${description.slice(0, SNIPPET_LENGTH)}` : ""}`;
        }),
    ]);
    return { title: board.title, link: `/kanban?board=${board._id}`, ...part(lines.join("\n"), offset) };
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
    return { title: canvas.title, link: `/canvas/${canvas._id}`, ...part(lines.join("\n"), offset) };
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
    return page && page.userId === userId && !page.isDeleted ? { kind, id, title: page.title } : null;
  },
});
