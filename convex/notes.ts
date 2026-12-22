import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { getActiveIdentity } from "./lib/activeIdentity";
import { cleanupDocumentUploads } from "./lib/uploadCleanup";
import { trimNoteVersions } from "./lib/versionRetention";
import { removeFileReferences, syncFileReferences } from "./lib/fileReferences";
import { listSummaries, removeNoteSummary, syncNoteSummary } from "./lib/noteSummaries";
import { extractFirstImageSrc, stripHtmlToText } from "../lib/html-utils";

// Stop reading note text for a search batch once this much has been read.
const SEARCH_TEXT_BATCH_LENGTH = 2 * 1024 * 1024;
const SEARCH_TEXT_BATCH_SIZE = 200;

// The note list, without the text of each note.
export const listNotePreviews = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) return [];
    const notes = await listSummaries(ctx, identity.subject);
    return notes.sort((a, b) => Number(!!b.isPinned) - Number(!!a.isPinned) || b.updatedAt - a.updatedAt);
  },
});

// Plain text for search. Answers for the first ids that fit in a batch, in order, and the
// caller asks again for the rest. Notes the caller can't read come back empty.
export const getSearchText = query({
  args: { ids: v.array(v.id("notes")) },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) return [];
    const texts: { id: Id<"notes">; text: string }[] = [];
    let length = 0;
    for (const id of new Set(args.ids.slice(0, SEARCH_TEXT_BATCH_SIZE))) {
      const note = await ctx.db.get("notes", id);
      const readable = note !== null && note.userId === identity.subject && !note.isDeleted;
      texts.push({ id, text: readable ? stripHtmlToText(note.content) : "" });
      // Counting other accounts' notes would reveal their size through the number of answers.
      if (!readable) continue;
      length += note.content.length;
      if (length >= SEARCH_TEXT_BATCH_LENGTH) break;
    }
    return texts;
  },
});

// Kept for tabs opened before listNotePreviews existed. Reads and returns every note's text.
export const listNoteSummaries = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) return [];
    const notes = await ctx.db
      .query("notes")
      .withIndex("by_user", (q) => q.eq("userId", identity.subject))
      .collect();
    return notes
      .filter((note) => !note.isDeleted)
      .sort((a, b) => Number(!!b.isPinned) - Number(!!a.isPinned) || b.updatedAt - a.updatedAt)
      .map((note) => {
        const searchText = stripHtmlToText(note.content);
        return {
          _id: note._id,
          title: note.title,
          updatedAt: note.updatedAt,
          isPinned: note.isPinned,
          tagIds: note.tagIds,
          preview: searchText.substring(0, 150),
          searchText,
          thumbnail: note.thumbnail ?? extractFirstImageSrc(note.content),
        };
      });
  },
});

export const countTrash = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) return 0;
    const trash = await ctx.db
      .query("notes")
      .withIndex("by_user_deleted", (q) => q.eq("userId", identity.subject).eq("isDeleted", true))
      .collect();
    return trash.length;
  },
});

// List active notes (not deleted)
export const listNotes = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) {
      return [];
    }

    const notes = await ctx.db
      .query("notes")
      .withIndex("by_user", (q) => q.eq("userId", identity.subject))
      .collect();

    // Filter out deleted notes and sort: pinned first, then by updatedAt
    return notes
      .filter((note) => !note.isDeleted)
      .sort((a, b) => {
        // Pinned notes first
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        // Then by updatedAt
        return b.updatedAt - a.updatedAt;
      });
  },
});

// List deleted notes (trash)
export const listTrash = query({
  args: {},
  handler: async (ctx) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) {
      return [];
    }

    const notes = await ctx.db
      .query("notes")
      .withIndex("by_user", (q) => q.eq("userId", identity.subject))
      .collect();

    return notes.filter((note) => note.isDeleted).sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
  },
});

async function getOwnedNote(ctx: QueryCtx, id: Id<"notes">) {
  const identity = await getActiveIdentity(ctx);
  if (!identity) return null;

  const note = await ctx.db.get("notes", id);
  return note?.userId === identity.subject ? note : null;
}

export const getNote = query({
  args: { id: v.id("notes") },
  handler: (ctx, { id }) => getOwnedNote(ctx, id),
});

export const getActiveNoteTitle = query({
  args: { id: v.id("notes") },
  handler: async (ctx, { id }) => {
    const note = await getOwnedNote(ctx, id);
    return note && !note.isDeleted ? note.title : null;
  },
});

export const createNote = mutation({
  args: {
    title: v.optional(v.string()),
    content: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) {
      throw new Error("Not authenticated");
    }

    const now = Date.now();
    const noteId = await ctx.db.insert("notes", {
      title: args.title || "Untitled",
      content: args.content || "",
      userId: identity.subject,
      createdAt: now,
      updatedAt: now,
      isDeleted: false,
      isPinned: false,
      tagIds: [],
    });

    await syncFileReferences(ctx, { documentId: noteId, noteId, userId: identity.subject }, args.content || "");
    await syncNoteSummary(ctx, noteId);
    return noteId;
  },
});

export const updateNote = mutation({
  args: {
    id: v.id("notes"),
    title: v.optional(v.string()),
    content: v.optional(v.string()),
    saveVersion: v.optional(v.boolean()),
    activeOnly: v.optional(v.boolean()),
    expected: v.optional(v.object({ title: v.string(), content: v.string() })),
  },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) {
      throw new Error("Not authenticated");
    }

    const note = await ctx.db.get("notes", args.id);
    if (!note || note.userId !== identity.subject) {
      throw new Error("Note not found or unauthorized");
    }

    if (args.activeOnly && note.isDeleted) throw new ConvexError("NOTE_DELETED");
    if (args.expected && (args.expected.title !== note.title || args.expected.content !== note.content)) {
      throw new ConvexError("NOTE_EDIT_CONFLICT");
    }

    const titleChanged = args.title !== undefined && args.title !== note.title;
    const contentChanged = args.content !== undefined && args.content !== note.content;
    if (!titleChanged && !contentChanged) return args.id;

    // Save version if requested and supplied fields changed.
    if (args.saveVersion) {
      const versionId = await ctx.db.insert("noteVersions", {
        noteId: args.id,
        title: note.title,
        content: note.content,
        userId: identity.subject,
        createdAt: Date.now(),
      });
      await syncFileReferences(ctx, { documentId: versionId, noteId: args.id, userId: identity.subject }, note.content);
      await trimNoteVersions(ctx, args.id);
    }

    const updates: { title?: string; content?: string; updatedAt: number } = {
      updatedAt: Date.now(),
    };

    if (titleChanged) {
      updates.title = args.title;
    }
    if (contentChanged) {
      updates.content = args.content;
    }

    await ctx.db.patch("notes", args.id, updates);
    if (contentChanged)
      await syncFileReferences(
        ctx,
        { documentId: args.id, noteId: args.id, userId: identity.subject },
        `${updates.content}\n${note.thumbnail ?? ""}`,
      );
    await syncNoteSummary(ctx, args.id);
    return args.id;
  },
});

// Soft delete (move to trash)
export const softDeleteNote = mutation({
  args: { id: v.id("notes") },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) {
      throw new Error("Not authenticated");
    }

    const note = await ctx.db.get("notes", args.id);
    if (!note || note.userId !== identity.subject) {
      throw new Error("Note not found or unauthorized");
    }

    await ctx.db.patch("notes", args.id, {
      isDeleted: true,
      deletedAt: Date.now(),
      isPinned: false,
    });
    await syncNoteSummary(ctx, args.id);

    return args.id;
  },
});

// Restore from trash
export const restoreNote = mutation({
  args: { id: v.id("notes") },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) {
      throw new Error("Not authenticated");
    }

    const note = await ctx.db.get("notes", args.id);
    if (!note || note.userId !== identity.subject) {
      throw new Error("Note not found or unauthorized");
    }

    await ctx.db.patch("notes", args.id, {
      isDeleted: false,
      deletedAt: undefined,
    });
    await syncNoteSummary(ctx, args.id);

    return args.id;
  },
});

// Permanent delete
export const deleteNote = mutation({
  args: { id: v.id("notes") },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) {
      throw new Error("Not authenticated");
    }

    const note = await ctx.db.get("notes", args.id);
    if (!note || note.userId !== identity.subject) {
      throw new Error("Note not found or unauthorized");
    }

    // Delete all versions
    const versions = await ctx.db
      .query("noteVersions")
      .withIndex("by_note", (q) => q.eq("noteId", args.id))
      .collect();

    for (const version of versions) {
      await removeFileReferences(ctx, version._id);
      await ctx.db.delete("noteVersions", version._id);
    }

    await removeFileReferences(ctx, args.id);
    await removeNoteSummary(ctx, args.id);
    await ctx.db.delete("notes", args.id);
    await cleanupDocumentUploads(ctx, identity.subject, { noteIds: [args.id] });
    return args.id;
  },
});

// Empty trash (delete all trashed notes older than 30 days or all)
export const emptyTrash = mutation({
  args: { all: v.optional(v.boolean()) },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) {
      throw new Error("Not authenticated");
    }

    const notes = await ctx.db
      .query("notes")
      .withIndex("by_user", (q) => q.eq("userId", identity.subject))
      .collect();

    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const toDelete = notes.filter(
      (note) => note.isDeleted && (args.all || (note.deletedAt && note.deletedAt < thirtyDaysAgo)),
    );

    for (const note of toDelete) {
      // Delete versions first
      const versions = await ctx.db
        .query("noteVersions")
        .withIndex("by_note", (q) => q.eq("noteId", note._id))
        .collect();

      for (const version of versions) {
        await removeFileReferences(ctx, version._id);
        await ctx.db.delete("noteVersions", version._id);
      }

      await removeFileReferences(ctx, note._id);
      await ctx.db.delete("notes", note._id);
    }

    await cleanupDocumentUploads(ctx, identity.subject, { noteIds: toDelete.map((note) => note._id) });

    return toDelete.length;
  },
});

// Toggle pin
export const togglePin = mutation({
  args: { id: v.id("notes") },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) {
      throw new Error("Not authenticated");
    }

    const note = await ctx.db.get("notes", args.id);
    if (!note || note.userId !== identity.subject) {
      throw new Error("Note not found or unauthorized");
    }

    await ctx.db.patch("notes", args.id, {
      isPinned: !note.isPinned,
      pinnedAt: !note.isPinned ? Date.now() : undefined,
    });
    await syncNoteSummary(ctx, args.id);

    return args.id;
  },
});

// Update note tags
export const updateNoteTags = mutation({
  args: {
    id: v.id("notes"),
    tagIds: v.array(v.id("tags")),
  },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) {
      throw new Error("Not authenticated");
    }

    const note = await ctx.db.get("notes", args.id);
    if (!note || note.userId !== identity.subject) {
      throw new Error("Note not found or unauthorized");
    }

    await ctx.db.patch("notes", args.id, {
      tagIds: args.tagIds,
    });
    await syncNoteSummary(ctx, args.id);

    return args.id;
  },
});
