import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { aiError, aiProvider } from "./lib/aiModels";

export default defineSchema({
  notes: defineTable({
    title: v.string(),
    content: v.string(), // Stores HTML from Tiptap editor
    contentFormat: v.optional(v.string()), // "html" | "markdown" (legacy)
    thumbnail: v.optional(v.string()), // First image URL for grid view preview
    userId: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
    // Soft delete
    isDeleted: v.optional(v.boolean()),
    deletedAt: v.optional(v.number()),
    // Pin/favorite
    isPinned: v.optional(v.boolean()),
    pinnedAt: v.optional(v.number()),
    // Tags
    tagIds: v.optional(v.array(v.id("tags"))),
  })
    // Preserve creation-time ordering for queries using this prefix index.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_user", ["userId"])
    .index("by_user_updated", ["userId", "updatedAt"])
    .index("by_user_deleted", ["userId", "isDeleted"])
    .index("by_user_pinned", ["userId", "isPinned"])
    // For the assistant. Content is HTML, whose tags rank low because every note has them.
    .searchIndex("search_title", { searchField: "title", filterFields: ["userId"] })
    .searchIndex("search_content", { searchField: "content", filterFields: ["userId"] }),

  // What lists show for each active note, so they never read every note's text.
  // Written with the note by convex/lib/noteSummaries.ts.
  noteSummaries: defineTable({
    noteId: v.id("notes"),
    userId: v.string(),
    title: v.string(),
    preview: v.string(),
    thumbnail: v.optional(v.string()),
    updatedAt: v.number(),
    isPinned: v.optional(v.boolean()),
    tagIds: v.optional(v.array(v.id("tags"))),
  })
    .index("by_note", ["noteId"])
    .index("by_user", ["userId"]),

  // One-time progress through the notes an account had before summaries existed.
  noteSummaryBackfills: defineTable({
    userId: v.string(),
    cursor: v.union(v.string(), v.null()),
    isDone: v.boolean(),
  }).index("by_user", ["userId"]),

  tags: defineTable({
    name: v.string(),
    color: v.string(),
    userId: v.string(),
    createdAt: v.number(),
  })
    // Preserve creation-time ordering for queries using this prefix index.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_user", ["userId"])
    .index("by_user_name", ["userId", "name"]),

  noteVersions: defineTable({
    noteId: v.id("notes"),
    title: v.string(),
    content: v.string(),
    userId: v.string(),
    createdAt: v.number(),
  })
    // Preserve creation-time ordering for queries using this prefix index.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_note", ["noteId"])
    .index("by_user", ["userId"])
    .index("by_note_created", ["noteId", "createdAt"]),

  // File uploads for notes and canvases
  uploads: defineTable({
    noteId: v.optional(v.id("notes")),
    canvasId: v.optional(v.id("canvases")),
    storageId: v.id("_storage"),
    filename: v.string(),
    mimeType: v.string(),
    size: v.number(),
    userId: v.string(),
    createdAt: v.number(),
  })
    .index("by_note", ["noteId"])
    .index("by_canvas", ["canvasId"])
    .index("by_storage", ["storageId"])
    .index("by_user_storage", ["userId", "storageId"])
    // Preserve creation-time ordering for queries using this prefix index.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_user", ["userId"]),

  // Saved file references and one-time legacy migration progress.
  fileReferences: defineTable({
    documentId: v.union(v.id("notes"), v.id("canvases"), v.id("noteVersions")),
    fileKey: v.string(),
    userId: v.string(),
    noteId: v.optional(v.id("notes")),
    canvasId: v.optional(v.id("canvases")),
  })
    .index("by_document", ["documentId"])
    .index("by_file", ["fileKey"]),

  uploadReferenceBackfills: defineTable({
    userId: v.string(),
    phase: v.union(v.literal("notes"), v.literal("canvases"), v.literal("noteVersions"), v.literal("done")),
    cursor: v.union(v.string(), v.null()),
  }).index("by_user", ["userId"]),

  pendingUploadCleanup: defineTable({
    userId: v.string(),
    uploadId: v.id("uploads"),
  }).index("by_user", ["userId"]),

  // Infinite Canvas tables
  canvases: defineTable({
    title: v.string(),
    content: v.string(), // Canvas shapes JSON
    userId: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
    // Soft delete
    isDeleted: v.optional(v.boolean()),
    deletedAt: v.optional(v.number()),
    // Pin/favorite
    isPinned: v.optional(v.boolean()),
    pinnedAt: v.optional(v.number()),
    // Tags (reuse existing tag system)
    tagIds: v.optional(v.array(v.id("tags"))),
  })
    // Preserve creation-time ordering for queries using this prefix index.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_user", ["userId"])
    .index("by_user_updated", ["userId", "updatedAt"])
    .index("by_user_deleted", ["userId", "isDeleted"])
    .index("by_user_pinned", ["userId", "isPinned"]),

  canvasAssets: defineTable({
    canvasId: v.id("canvases"),
    assetId: v.string(), // tldraw asset ID
    storageId: v.id("_storage"),
    userId: v.string(),
    mimeType: v.string(),
    createdAt: v.number(),
  })
    .index("by_canvas", ["canvasId"])
    .index("by_storage", ["storageId"])
    .index("by_user_storage", ["userId", "storageId"])
    .index("by_asset_id", ["assetId"]),

  // Kanban boards
  kanbanBoards: defineTable({
    title: v.string(),
    userId: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
    isDeleted: v.optional(v.boolean()),
    deletedAt: v.optional(v.number()),
    isPinned: v.optional(v.boolean()),
    pinnedAt: v.optional(v.number()),
  })
    // Preserve creation-time ordering for queries using this prefix index.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_user", ["userId"])
    .index("by_user_updated", ["userId", "updatedAt"])
    .index("by_user_deleted", ["userId", "isDeleted"]),

  // Kanban columns (belong to a board)
  kanbanColumns: defineTable({
    boardId: v.id("kanbanBoards"),
    title: v.string(),
    order: v.number(), // float for drag reordering
    userId: v.string(),
    createdAt: v.number(),
  })
    // Preserve creation-time ordering for queries using this prefix index.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_board", ["boardId"])
    .index("by_board_order", ["boardId", "order"]),

  // Kanban cards (belong to a column)
  kanbanCards: defineTable({
    boardId: v.id("kanbanBoards"),
    columnId: v.id("kanbanColumns"),
    sourceNoteId: v.optional(v.id("notes")),
    title: v.string(),
    description: v.optional(v.string()), // Tiptap HTML
    order: v.number(), // float for drag reordering
    dueDate: v.optional(v.number()), // Unix ms timestamp
    tagIds: v.optional(v.array(v.id("tags"))),
    userId: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
    isDeleted: v.optional(v.boolean()),
    deletedAt: v.optional(v.number()),
  })
    // Preserve creation-time ordering for queries using this prefix index.
    // eslint-disable-next-line @convex-dev/no-duplicate-indexes
    .index("by_column", ["columnId"])
    .index("by_board", ["boardId"])
    .index("by_user_deleted", ["userId", "isDeleted"])
    .index("by_column_order", ["columnId", "order"]),

  // Assistant conversations. The agent component stores their messages, keyed by threadId.
  aiChats: defineTable({
    userId: v.string(),
    threadId: v.string(),
    title: v.string(),
    updatedAt: v.number(),
    // Set while an answer is being written.
    runStartedAt: v.optional(v.number()),
    runOrder: v.optional(v.number()),
    // Ends the run if the answer never does.
    runExpiryId: v.optional(v.id("_scheduled_functions")),
    // Why the last answer failed.
    error: v.optional(aiError),
  })
    .index("by_thread", ["threadId"])
    .index("by_user_updated", ["userId", "updatedAt"])
    .index("by_user_run", ["userId", "runStartedAt"]),

  // A user's own provider key, encrypted with AI_KEY_SECRET. Never returned to a client.
  aiKeys: defineTable({
    userId: v.string(),
    provider: aiProvider,
    ciphertext: v.bytes(),
    iv: v.bytes(),
    last4: v.string(),
    createdAt: v.number(),
  }).index("by_user", ["userId"]),

  // Free allowance used in a month, for each user and for the whole app.
  aiUsage: defineTable({
    scope: v.string(), // A user ID, or "app"
    month: v.string(), // "2026-12", in UTC
    questions: v.number(),
    costMicros: v.number(), // Millionths of a US dollar
  }).index("by_scope_month", ["scope", "month"]),
});
