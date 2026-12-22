import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import { extractFirstImageSrc, stripHtmlToText } from "../../lib/html-utils";

const PREVIEW_LENGTH = 150;

function summarize(note: Doc<"notes">) {
  return {
    title: note.title,
    updatedAt: note.updatedAt,
    isPinned: note.isPinned,
    tagIds: note.tagIds,
    preview: stripHtmlToText(note.content).substring(0, PREVIEW_LENGTH),
    thumbnail: note.thumbnail ?? extractFirstImageSrc(note.content) ?? undefined,
  };
}

async function writeSummary(ctx: MutationCtx, note: Doc<"notes">): Promise<void> {
  const existing = await findSummary(ctx, note._id);
  const summary = { noteId: note._id, userId: note.userId, ...summarize(note) };
  if (existing) await ctx.db.replace("noteSummaries", existing._id, summary);
  else await ctx.db.insert("noteSummaries", summary);
}

function findSummary(ctx: MutationCtx, noteId: Id<"notes">) {
  return ctx.db
    .query("noteSummaries")
    .withIndex("by_note", (q) => q.eq("noteId", noteId))
    .unique();
}

function findBackfill(ctx: QueryCtx | MutationCtx, userId: string) {
  return ctx.db
    .query("noteSummaryBackfills")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
}

// Call after every write to a note, in the same mutation. Only active notes have a summary.
export async function syncNoteSummary(ctx: MutationCtx, noteId: Id<"notes">): Promise<void> {
  const note = await ctx.db.get("notes", noteId);
  if (!note || note.isDeleted) await removeNoteSummary(ctx, noteId);
  else await writeSummary(ctx, note);
  if (note && !(await findBackfill(ctx, note.userId))) await backfillNextPage(ctx, note.userId);
}

export async function removeNoteSummary(ctx: MutationCtx, noteId: Id<"notes">): Promise<void> {
  const summary = await findSummary(ctx, noteId);
  if (summary) await ctx.db.delete("noteSummaries", summary._id);
}

// Summarizes one page of an account's existing notes. Accounts that fit in a page finish
// inside their first write, and larger ones continue in the background.
export async function backfillNextPage(ctx: MutationCtx, userId: string): Promise<void> {
  const state = await findBackfill(ctx, userId);
  if (state?.isDone) return;
  const { page, isDone, continueCursor } = await ctx.db
    .query("notes")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .paginate({
      cursor: state?.cursor ?? null,
      numItems: 50,
      maximumRowsRead: 50,
      maximumBytesRead: 1024 * 1024,
    });
  for (const note of page) if (!note.isDeleted) await writeSummary(ctx, note);
  const next = { userId, isDone, cursor: isDone ? null : continueCursor };
  if (state) await ctx.db.replace("noteSummaryBackfills", state._id, next);
  else await ctx.db.insert("noteSummaryBackfills", next);
  if (!isDone) await ctx.scheduler.runAfter(0, internal.noteSummaries.continueBackfill, { userId });
}

export async function listSummaries(ctx: QueryCtx, userId: string) {
  const backfill = await findBackfill(ctx, userId);
  if (backfill?.isDone) {
    const summaries = await ctx.db
      .query("noteSummaries")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .collect();
    return summaries.map(({ noteId, title, updatedAt, isPinned, tagIds, preview, thumbnail }) => ({
      _id: noteId,
      title,
      updatedAt,
      isPinned,
      tagIds,
      preview,
      thumbnail: thumbnail ?? null,
    }));
  }
  // Until the account's existing notes are summarized, read the notes themselves.
  const notes = await ctx.db
    .query("notes")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  return notes
    .filter((note) => !note.isDeleted)
    .map((note) => {
      const summary = summarize(note);
      return { _id: note._id, ...summary, thumbnail: summary.thumbnail ?? null };
    });
}

export async function removeUserSummaries(ctx: MutationCtx, userId: string): Promise<void> {
  const summaries = await ctx.db
    .query("noteSummaries")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .collect();
  for (const summary of summaries) await ctx.db.delete("noteSummaries", summary._id);
  const backfill = await findBackfill(ctx, userId);
  if (backfill) await ctx.db.delete("noteSummaryBackfills", backfill._id);
}
