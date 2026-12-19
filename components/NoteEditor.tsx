"use client";

import dynamic from "next/dynamic";
import { useState, useEffect, useCallback, useRef, useMemo, useSyncExternalStore, ViewTransition } from "react";
import { useQuery, useMutation, useConvexAuth, useConvexConnectionState } from "convex/react";
import { ConvexError } from "convex/values";
import { useAppHotkeys, useFormatForDisplay, useHotkey } from "@tanstack/react-hotkeys";
import { api } from "@/convex/_generated/api";
import type { Id, Doc } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { TagAssigner, TagDot } from "@/components/TagManager";
import { RichTextEditor } from "@/components/editor";
import type { RichTextEditorRef } from "@/components/editor/RichTextEditor";
import { TitleTextarea } from "@/components/editor/TitleTextarea";
import { Pin, History, Sparkles, MoreHorizontal, ArrowLeft, X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { useImageUpload } from "@/lib/use-image-upload";
import { extractTitleFromHtml, stripHtmlToText } from "@/lib/html-utils";
import { useAutosave } from "@/lib/use-autosave";
import { getRelativeTime } from "@/lib/relative-time";
import { appHotkeys } from "@/lib/hotkeys";
import { cn } from "@/lib/utils";
import {
  acknowledgeDraft,
  cacheNote,
  discardDraft,
  noteText,
  rebaseDraft,
  recordSubmission,
  writeDraft,
  type NoteText,
} from "@/lib/offline-notes";
import { holdDraft } from "@/lib/offline-sync";
import { SaveStatus } from "@/components/SaveStatus";
import { useToast } from "@/components/ui/toast-notification";

type NoteDraft = Pick<Doc<"notes">, "title" | "content">;
// Device storage keeps at most this much typing unwritten.
const DRAFT_WRITE_INTERVAL = 300;
interface PendingDraft {
  key: string;
  owner: string;
  id: Id<"notes">;
  base: NoteText;
  text: NoteText;
}

// New notes are stored as "Untitled". Show that as the field's placeholder, not as text to delete.
function titleText(title: string) {
  return title === "Untitled" ? "" : title;
}

interface NoteEditorProps {
  noteId: Id<"notes"> | null;
  initialNote?: Doc<"notes"> | null;
}

const VersionHistory = dynamic(() => import("@/components/VersionHistory").then((mod) => mod.VersionHistory), {
  ssr: false,
});
const KanbanCardModal = dynamic(
  () => import("@/components/kanban/KanbanCardModal").then((mod) => mod.KanbanCardModal),
  { ssr: false },
);

export function NoteEditor({ noteId, initialNote }: NoteEditorProps) {
  const formatForDisplay = useFormatForDisplay();
  // The user's bindings, for labels.
  const boundHotkeys = useAppHotkeys();
  const router = useRouter();
  const { toast } = useToast();
  const { isAuthenticated } = useConvexAuth();
  const { isWebSocketConnected } = useConvexConnectionState();
  const liveNote = useQuery(api.notes.getNote, noteId && isAuthenticated ? { id: noteId } : "skip");
  const note = liveNote === undefined ? initialNote : liveNote;
  const isNoteReady = note != null;
  const editingActiveNote = note?.isDeleted === false;
  const tags = useQuery(api.tags.listTags, isAuthenticated ? {} : "skip");
  const updateNote = useMutation(api.notes.updateNote);
  const togglePin = useMutation(api.notes.togglePin);
  const updateNoteTags = useMutation(api.notes.updateNoteTags);
  const createVersion = useMutation(api.versions.createVersion);
  const restoreVersion = useMutation(api.versions.restoreVersion);

  const [content, setContent] = useState(initialNote?.content ?? "");
  const [title, setTitle] = useState(titleText(initialNote?.title ?? ""));
  const [showVersions, setShowVersions] = useState(false);
  const [showTags, setShowTags] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const restoringRef = useRef(false);
  const [taskSelection, setTaskSelection] = useState<string | null>(null);
  const editorRef = useRef<RichTextEditorRef>(null);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const versionTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const lastSubmittedRef = useRef<NoteDraft | null>(null);
  const lastVersionRef = useRef({ title: "", content: "" });
  const [loadedNoteId, setLoadedNoteId] = useState(initialNote?._id ?? null);
  const [conflict, setConflict] = useState(false);
  const prevNoteIdRef = useRef<Id<"notes"> | null>(null);

  const journal = useRef<string | null>(null);
  const [localSave, setLocalSave] = useState<{ id: Id<"notes">; failed: boolean } | null>(null);
  const latestEdit = useRef<NoteDraft | null>(null);
  const autosaveSettled = useRef<() => Promise<void>>(async () => {});
  const pendingDraft = useRef<PendingDraft | null>(null);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftWrites = useRef(Promise.resolve());
  // Write the newest queued edit now. Writes run in order and never reject.
  const flushDraft = useCallback(() => {
    if (draftTimer.current !== null) clearTimeout(draftTimer.current);
    draftTimer.current = null;
    const pending = pendingDraft.current;
    pendingDraft.current = null;
    if (pending) {
      const { key, owner, id, base, text } = pending;
      draftWrites.current = draftWrites.current.then(() =>
        writeDraft(key, owner, id, base, text)
          .then(() => {
            if (latestEdit.current === text) setLocalSave({ id, failed: false });
          })
          .catch(() => {
            if (latestEdit.current === text) setLocalSave({ id, failed: true });
          }),
      );
    }
    return draftWrites.current;
  }, []);
  const dropPendingDraft = useCallback(() => {
    if (draftTimer.current !== null) clearTimeout(draftTimer.current);
    draftTimer.current = null;
    pendingDraft.current = null;
    return draftWrites.current;
  }, []);
  useEffect(() => {
    function flushHidden() {
      if (document.visibilityState === "hidden") void flushDraft();
    }
    document.addEventListener("visibilitychange", flushHidden);
    window.addEventListener("pagehide", flushDraft);
    return () => {
      document.removeEventListener("visibilitychange", flushHidden);
      window.removeEventListener("pagehide", flushDraft);
    };
  }, [flushDraft]);
  useEffect(() => {
    if (!noteId || !window.indexedDB) return;
    const key = crypto.randomUUID();
    journal.current = key;
    const release = holdDraft(key);
    return () => {
      const written = flushDraft();
      // Autosave flushes the note being left in a later cleanup. Keep the draft
      // until that write settles so reconnect sync cannot submit it a second time.
      queueMicrotask(() => {
        void Promise.all([written, autosaveSettled.current()]).finally(() => {
          if (journal.current === key) journal.current = null;
          release();
        });
      });
    };
  }, [noteId, flushDraft]);
  useEffect(() => {
    if (note && !note.isDeleted && window.indexedDB) {
      void cacheNote(note.userId, note._id, note).catch(console.error);
    }
  }, [note]);

  // Copy edits to device storage at most once per DRAFT_WRITE_INTERVAL instead of on every keystroke.
  function persistEdit(nextTitle: string, nextContent: string) {
    const key = journal.current;
    if (!key || !note || note.isDeleted) return;
    const text = { title: nextTitle || "Untitled", content: nextContent };
    latestEdit.current = text;
    const queued = pendingDraft.current?.key === key ? pendingDraft.current : null;
    pendingDraft.current = {
      key,
      owner: note.userId,
      id: note._id,
      base: queued?.base ?? lastSubmittedRef.current ?? noteText(note),
      text,
    };
    draftTimer.current ??= setTimeout(flushDraft, DRAFT_WRITE_INTERVAL);
  }

  // Sync state when note changes - defer state updates to avoid synchronous setState
  useEffect(() => {
    if (note && prevNoteIdRef.current !== noteId) {
      // Convert markdown to HTML if needed (legacy content)
      const noteContent = note.content || "";
      // Use queueMicrotask to avoid synchronous setState in effect
      queueMicrotask(() => {
        setTitle(titleText(note.title));
        setContent(noteContent);
        setLoadedNoteId(noteId);
        setConflict(false);
        setShowVersions(false);
        setShowTags(false);
        setRestoring(false);
      });
      lastSubmittedRef.current = { title: note.title, content: noteContent };
      lastVersionRef.current = { title: note.title, content: noteContent };
      prevNoteIdRef.current = noteId;
    } else if (!note && noteId === null) {
      queueMicrotask(() => {
        setTitle("");
        setContent("");
        setLoadedNoteId(null);
      });
      lastSubmittedRef.current = null;
      lastVersionRef.current = { title: "", content: "" };
      prevNoteIdRef.current = null;
    }
  }, [note, noteId]);

  // Create version after significant edits (5 min of no changes)
  const saveVersion = useCallback(
    async (versionTitle: string, versionContent: string) => {
      if (!noteId || !isNoteReady) return;

      if (versionTitle === lastVersionRef.current.title && versionContent === lastVersionRef.current.content) {
        return;
      }

      try {
        await createVersion({
          noteId,
          title: versionTitle || "Untitled",
          content: versionContent,
        });
        lastVersionRef.current = { title: versionTitle, content: versionContent };
      } catch (error) {
        console.error("Failed to create version:", error);
      }
    },
    [noteId, isNoteReady, createVersion],
  );

  // Compare against submitted edits so reverting during a slow save is preserved.
  const saveNote = useCallback(
    async (draft: NoteDraft) => {
      if (!noteId) return;
      const previous = lastSubmittedRef.current;
      const updates: Partial<NoteDraft> = {};
      if (draft.title !== previous?.title) updates.title = draft.title;
      if (draft.content !== previous?.content) updates.content = draft.content;
      const key = journal.current;
      if (key) await flushDraft();
      if (updates.title === undefined && updates.content === undefined) {
        if (key) await acknowledgeDraft(key, draft).catch(console.error);
        return;
      }

      lastSubmittedRef.current = draft;
      try {
        if (key) await recordSubmission(key, draft).catch(console.error);
        await updateNote({ id: noteId, ...updates, activeOnly: editingActiveNote, expected: previous ?? undefined });
        if (key) await acknowledgeDraft(key, draft).catch(console.error);
      } catch (error) {
        lastSubmittedRef.current = previous;
        if (error instanceof ConvexError && error.data === "NOTE_EDIT_CONFLICT") {
          setConflict(true);
        }
        throw error;
      }
    },
    [noteId, updateNote, editingActiveNote, flushDraft],
  );

  const draft = useMemo(() => ({ title: title || "Untitled", content }), [title, content]);
  const autosave = useAutosave(
    draft,
    saveNote,
    isNoteReady && noteId !== null && loadedNoteId === noteId && !conflict && !restoring,
  );
  // Only mention device storage while disconnected; online saves sync within seconds.
  const deviceSave =
    !isWebSocketConnected && localSave?.id === noteId && autosave.status !== "saved" && autosave.status !== "error"
      ? localSave
      : null;
  useEffect(() => {
    autosaveSettled.current = autosave.settled;
  }, [autosave.settled]);

  useEffect(() => {
    if (!liveNote || liveNote._id !== noteId || loadedNoteId !== noteId || conflict || restoring) return;
    const previous = lastSubmittedRef.current;
    if (!previous || draft.title !== previous.title || draft.content !== previous.content) return;
    if (liveNote.title === previous.title && liveNote.content === previous.content) return;
    // Convex completes saves after subscriptions reflect their writes, so a saved
    // draft can accept the latest snapshot even if another device reverted it.
    if (autosave.status !== "saved") return;
    lastSubmittedRef.current = { title: liveNote.title, content: liveNote.content };
    queueMicrotask(() => {
      setTitle(titleText(liveNote.title));
      setContent(liveNote.content);
    });
  }, [liveNote, noteId, loadedNoteId, conflict, restoring, draft, autosave.status]);

  const resolveConflict = async (keepLocal: boolean) => {
    if (!liveNote) return;
    await autosave.discardPending();
    lastSubmittedRef.current = { title: liveNote.title, content: liveNote.content };
    if (journal.current) {
      if (keepLocal) {
        await flushDraft();
        await rebaseDraft(journal.current, liveNote).catch(console.error);
      } else {
        await dropPendingDraft();
        await discardDraft(journal.current).catch(console.error);
      }
    }
    if (!keepLocal) {
      setTitle(titleText(liveNote.title));
      setContent(liveNote.content);
    }
    setConflict(false);
  };

  // Debounced version creation (5 minutes)
  useEffect(() => {
    if (versionTimeoutRef.current) {
      clearTimeout(versionTimeoutRef.current);
    }

    if (restoring || conflict || !noteId || !isNoteReady) return;

    versionTimeoutRef.current = setTimeout(
      () => {
        saveVersion(draft.title, draft.content);
      },
      5 * 60 * 1000,
    );

    return () => {
      if (versionTimeoutRef.current) {
        clearTimeout(versionTimeoutRef.current);
      }
    };
  }, [draft, saveVersion, restoring, conflict, noteId, isNoteReady]);

  const handleContentChange = (newContent: string) => {
    // An untitled note takes its first line as the title, and follows that line until the title
    // is changed by hand.
    const followsText = !title || title === "Untitled" || title === extractTitleFromHtml(content);
    const nextTitle = followsText ? extractTitleFromHtml(newContent) : title;
    persistEdit(nextTitle, newContent);
    setContent(newContent);
    setTitle(nextTitle);
  };

  const handleTogglePin = async () => {
    if (!noteId) return;
    await togglePin({ id: noteId });
  };

  const handleUpdateTags = async (tagIds: Id<"tags">[]) => {
    if (!noteId) return;
    await updateNoteTags({ id: noteId, tagIds });
  };

  async function handleRemoveTag(tagId: Id<"tags">) {
    try {
      await handleUpdateTags((note?.tagIds ?? []).filter((id) => id !== tagId));
    } catch (error) {
      console.error("Failed to remove tag:", error);
      toast({ type: "error", title: "Could not remove tag", description: "Please try again." });
    }
  }

  async function handleRestoreVersion(versionId: Id<"noteVersions">) {
    if (!noteId || conflict || restoringRef.current) return;
    restoringRef.current = true;
    setRestoring(true);
    const restoringNoteId = noteId;
    try {
      // Drain submitted writes, discard queued drafts, then save the exact draft
      // being replaced so the restore mutation can snapshot it atomically.
      await autosave.discardPending();
      if (prevNoteIdRef.current !== restoringNoteId) return;
      await saveNote(draft);
      if (prevNoteIdRef.current !== restoringNoteId) return;
      const restored = await restoreVersion({ noteId: restoringNoteId, versionId, expected: draft });
      if (prevNoteIdRef.current !== restoringNoteId) return;
      lastSubmittedRef.current = restored;
      lastVersionRef.current = restored;
      setTitle(titleText(restored.title));
      setContent(restored.content);
      setShowVersions(false);
      toast({ type: "success", title: "Version restored" });
    } catch (cause) {
      console.error("Failed to restore version:", cause);
      if (prevNoteIdRef.current !== restoringNoteId) return;
      if (cause instanceof ConvexError && cause.data === "NOTE_EDIT_CONFLICT") setConflict(true);
      toast({
        type: "error",
        title: "Could not restore version",
        description: "Your draft has been kept. Please try again or resolve the conflicting changes.",
      });
    } finally {
      restoringRef.current = false;
      if (prevNoteIdRef.current === restoringNoteId) setRestoring(false);
    }
  }

  // Image upload handler using Convex storage
  const { uploadImage } = useImageUpload({ noteId: noteId ?? undefined });

  const handleImageUpload = async (file: File): Promise<string> => {
    try {
      const url = await uploadImage(file);
      return url;
    } catch (error) {
      console.error("Failed to upload image:", error);
      // Fallback to base64 if upload fails
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }
  };

  const tagsById = useMemo(() => {
    const availableTags = tags ?? [];
    return new Map(availableTags.map((tag) => [tag._id, tag]));
  }, [tags]);

  const noteTags = useMemo(() => {
    return (note?.tagIds || [])
      .map((tagId: Id<"tags">) => tagsById.get(tagId))
      .filter((tag): tag is NonNullable<typeof tag> => tag !== undefined);
  }, [note?.tagIds, tagsById]);

  // The task dialog and version history own the keyboard while open; restoring locks the note.
  const editorHotkeys = note != null && !restoring && taskSelection === null;
  useHotkey(appHotkeys["note.history"], () => setShowVersions(true), { enabled: editorHotkeys });
  useHotkey(appHotkeys["note.tags"], () => setShowTags((open) => !open), { enabled: editorHotkeys });
  useHotkey(
    appHotkeys["note.switchField"],
    () => {
      const title = titleRef.current;
      if (title && document.activeElement !== title) {
        title.focus();
        title.setSelectionRange(title.value.length, title.value.length);
      } else {
        editorRef.current?.focus();
      }
    },
    { enabled: editorHotkeys },
  );

  function shortcutLabel(id: "note.new" | "note.history" | "note.tags") {
    const hotkey = boundHotkeys[id].hotkey;
    return hotkey ? formatForDisplay(hotkey) : null;
  }
  const newNoteLabel = shortcutLabel("note.new");
  const historyLabel = shortcutLabel("note.history");

  if (!noteId) {
    return (
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        className="flex-1 flex items-center justify-center bg-background"
      >
        <div className="text-center text-muted-foreground">
          <motion.div
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.1, type: "spring", stiffness: 200 }}
          >
            <Sparkles className="h-16 w-16 mx-auto mb-4 text-primary/30" />
          </motion.div>
          <motion.p
            initial={{ y: 10, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.2 }}
            className="text-lg font-medium"
          >
            Select a note or create a new one
          </motion.p>
          {newNoteLabel && (
            <motion.p
              initial={{ y: 10, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: 0.3 }}
              className="text-sm mt-2 opacity-75"
            >
              Press <kbd className="px-2 py-1 rounded-md bg-muted text-xs font-mono">{newNoteLabel}</kbd> to create
            </motion.p>
          )}
        </div>
      </motion.div>
    );
  }

  if (!note) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background">
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1, ease: "linear" }}
          className="h-6 w-6 border-2 border-primary border-t-transparent rounded-full"
        />
      </div>
    );
  }

  const actions = (
    <div className="flex h-12 shrink-0 items-center gap-0.5 px-1 md:h-11">
      <Button
        variant="ghost"
        size="icon"
        className="mr-auto size-10 shrink-0 md:hidden"
        aria-label="Back to notes"
        onClick={() => router.push("/notes")}
      >
        <ArrowLeft className="size-5" />
      </Button>

      {/* Fixed slot so status changes never shift the toolbar */}
      <div className="flex min-w-20 justify-end pr-1.5 max-lg:md:mr-auto max-lg:md:justify-start max-lg:md:pl-2">
        {deviceSave ? (
          <span role="status" className="whitespace-nowrap text-xs text-muted-foreground">
            {deviceSave.failed ? "Can't save offline" : "Saved offline"}
          </span>
        ) : (
          <SaveStatus status={autosave.status} retry={autosave.retry} savedLabel="Synced" quiet />
        )}
      </div>

      <div className="flex max-md:[&>button]:size-10">
        <TagAssigner
          disabled={restoring}
          selectedTagIds={note.tagIds || []}
          onUpdateTags={handleUpdateTags}
          open={showTags}
          onOpenChange={setShowTags}
          shortcutLabel={shortcutLabel("note.tags") ?? undefined}
        />
      </div>

      <Button
        variant="ghost"
        size="sm"
        className={cn(
          "hidden size-8 p-0 md:inline-flex",
          note.isPinned ? "text-amber-500 hover:text-amber-500" : "text-muted-foreground hover:text-foreground",
        )}
        onClick={handleTogglePin}
        aria-label={note.isPinned ? "Unpin note" : "Pin note"}
        title={note.isPinned ? "Unpin note" : "Pin note"}
      >
        <Pin className={cn("size-4", note.isPinned && "fill-current")} />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="hidden size-8 p-0 text-muted-foreground hover:text-foreground md:inline-flex"
        onClick={() => setShowVersions(true)}
        aria-label="Version history"
        title={historyLabel ? `Version history (${historyLabel})` : "Version history"}
      >
        <History className="size-4" />
      </Button>

      {/* Phones keep the less common actions in a menu */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="size-10 p-0 text-muted-foreground hover:text-foreground md:hidden"
            aria-label="Note options"
          >
            <MoreHorizontal className="size-5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48 *:min-h-10">
          <DropdownMenuItem onClick={handleTogglePin}>
            <Pin className={cn(note.isPinned && "fill-amber-500 text-amber-500")} />
            {note.isPinned ? "Unpin note" : "Pin note"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => setShowVersions(true)}>
            <History />
            Version history
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );

  const header = (
    <header className="pt-5 pb-6 md:pt-12 md:pb-8">
      <ViewTransition name={`note-title-${noteId}`}>
        <div>
          <TitleTextarea
            ref={titleRef}
            aria-label="Note title"
            value={title}
            disabled={restoring}
            onValueChange={(value) => {
              persistEdit(value, content);
              setTitle(value);
            }}
            onEnter={() => editorRef.current?.focus()}
            placeholder="Untitled"
            // The caret shows focus, as it does in the text below.
            className="border-none p-0 text-3xl leading-tight font-bold tracking-tight caret-primary outline-none placeholder:text-muted-foreground/40 focus-visible:ring-0! md:text-[2.5rem]"
          />
        </div>
      </ViewTransition>

      <div className="mt-3 flex min-h-6 flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted-foreground">
        <NoteFacts content={note.content} updatedAt={note.updatedAt} />
        {noteTags.length > 0 && (
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <AnimatePresence initial={false}>
              {noteTags.map((tag) => (
                <motion.span
                  key={tag._id}
                  initial={{ scale: 0.9, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.9, opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="inline-flex h-6 max-w-full items-center gap-1.5 rounded-full border px-2 text-xs font-medium text-foreground md:pr-1"
                >
                  <TagDot color={tag.color} />
                  <span className="truncate">{tag.name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${tag.name} tag`}
                    title={`Remove ${tag.name}`}
                    disabled={restoring}
                    onClick={() => void handleRemoveTag(tag._id)}
                    // Too small to tap on a phone, where the tag menu removes tags.
                    className="hidden rounded-full p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none md:block"
                  >
                    <X className="size-3" />
                  </button>
                </motion.span>
              ))}
            </AnimatePresence>
          </div>
        )}
      </div>
    </header>
  );

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-background">
      {conflict && (
        <div role="alert" className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-muted/50 px-4 py-2 text-sm">
          <span>This note changed on another device. Choose which version to keep.</span>
          <Button size="sm" variant="outline" onClick={() => void resolveConflict(false)}>
            Use other version
          </Button>
          <Button size="sm" variant="outline" onClick={() => void resolveConflict(true)}>
            Keep my version
          </Button>
        </div>
      )}

      <div className="min-h-0 flex-1">
        <RichTextEditor
          ref={editorRef}
          content={content}
          editable={!restoring}
          onChange={handleContentChange}
          onImageUpload={handleImageUpload}
          onCreateTask={isAuthenticated && noteId && !note.isDeleted ? setTaskSelection : undefined}
          actions={actions}
          header={header}
        />
      </div>

      {noteId && taskSelection !== null && (
        <KanbanCardModal
          sourceNote={{ id: noteId, title: draft.title, selection: taskSelection }}
          tags={tags ?? []}
          open
          onClose={() => setTaskSelection(null)}
          onCloseAutoFocus={() => editorRef.current?.focus()}
          onCreated={(boardId, cardId) => {
            toast({
              type: "success",
              title: "Task created",
              action: {
                label: "View task",
                onClick: () => router.push(`/kanban?board=${boardId}&card=${cardId}`),
              },
            });
          }}
        />
      )}

      {/* Version history modal */}
      <AnimatePresence>
        {showVersions && (
          <VersionHistory
            noteId={noteId}
            onClose={() => setShowVersions(false)}
            onRestore={handleRestoreVersion}
            restoring={restoring}
            restoreDisabled={conflict || !!note.isDeleted}
          />
        )}
      </AnimatePresence>
    </div>
  );
}

interface NoteFactsProps {
  /** The saved text, so typing doesn't recount a long note on every key. */
  content: string;
  updatedAt: number;
}

function NoteFacts({ content, updatedAt }: NoteFactsProps) {
  const text = stripHtmlToText(content);
  const words = text ? text.split(" ").length : 0;
  // Left out of the server's HTML, which can't know how long ago it is when the page appears.
  const edited = useSyncExternalStore(
    subscribeToMinutes,
    () => getRelativeTime(updatedAt),
    () => null,
  );

  return (
    <p className="tabular-nums">
      {edited && `Edited ${edited}`}
      {edited && words > 0 && " · "}
      {words > 0 && `${words.toLocaleString("en-US")} ${words === 1 ? "word" : "words"}`}
    </p>
  );
}

function subscribeToMinutes(onChange: () => void) {
  const timer = setInterval(onChange, 60_000);
  return () => clearInterval(timer);
}
