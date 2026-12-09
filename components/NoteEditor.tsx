"use client";

import dynamic from "next/dynamic";
import { useState, useEffect, useCallback, useRef, useMemo, ViewTransition } from "react";
import { useQuery, useMutation, useConvexAuth, useConvexConnectionState } from "convex/react";
import { ConvexError } from "convex/values";
import { useAppHotkeys, useFormatForDisplay, useHotkey } from "@tanstack/react-hotkeys";
import { api } from "@/convex/_generated/api";
import type { Id, Doc } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { TagAssigner } from "@/components/TagManager";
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
import { extractTitleFromHtml } from "@/lib/html-utils";
import { useAutosave } from "@/lib/use-autosave";
import { tagColorProps } from "@/lib/tag-color";
import { appHotkeys } from "@/lib/hotkeys";
import { cn } from "@/lib/utils";
import { acknowledgeDraft, cacheNote, discardDraft, noteText, rebaseDraft, recordSubmission, writeDraft, type NoteText } from "@/lib/offline-notes";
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

interface NoteEditorProps {
  noteId: Id<"notes"> | null;
  initialNote?: Doc<"notes"> | null;
}

const VersionHistory = dynamic(
  () => import("@/components/VersionHistory").then((mod) => mod.VersionHistory),
  { ssr: false }
);
const KanbanCardModal = dynamic(
  () => import("@/components/kanban/KanbanCardModal").then((mod) => mod.KanbanCardModal),
  { ssr: false }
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
  const [title, setTitle] = useState(initialNote?.title ?? "");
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
          .then(() => { if (latestEdit.current === text) setLocalSave({ id, failed: false }); })
          .catch(() => { if (latestEdit.current === text) setLocalSave({ id, failed: true }); }),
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
        setTitle(note.title);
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

      if (
        versionTitle === lastVersionRef.current.title &&
        versionContent === lastVersionRef.current.content
      ) {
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
    [noteId, isNoteReady, createVersion]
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
    [noteId, updateNote, editingActiveNote, flushDraft]
  );

  const draft = useMemo(() => ({ title: title || "Untitled", content }), [title, content]);
  const autosave = useAutosave(draft, saveNote, isNoteReady && noteId !== null && loadedNoteId === noteId && !conflict && !restoring);
  // Only mention device storage while disconnected; online saves sync within seconds.
  const deviceSave = !isWebSocketConnected && localSave?.id === noteId && autosave.status !== "saved" && autosave.status !== "error"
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
      setTitle(liveNote.title);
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
      setTitle(liveNote.title);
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

    versionTimeoutRef.current = setTimeout(() => {
      saveVersion(title, content);
    }, 5 * 60 * 1000);

    return () => {
      if (versionTimeoutRef.current) {
        clearTimeout(versionTimeoutRef.current);
      }
    };
  }, [title, content, saveVersion, restoring, conflict, noteId, isNoteReady]);

  const handleContentChange = (newContent: string) => {
    const nextTitle = !title || title === "Untitled"
      ? extractTitleFromHtml(newContent).substring(0, 100) || title
      : title;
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
      setTitle(restored.title);
      setContent(restored.content);
      setShowVersions(false);
      toast({ type: "success", title: "Version restored" });
    } catch (cause) {
      console.error("Failed to restore version:", cause);
      if (prevNoteIdRef.current !== restoringNoteId) return;
      if (cause instanceof ConvexError && cause.data === "NOTE_EDIT_CONFLICT") setConflict(true);
      toast({ type: "error", title: "Could not restore version", description: "Your draft has been kept. Please try again or resolve the conflicting changes." });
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

  return (
    <motion.div 
      initial={false}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      // Phones scroll the title away with the note. Larger screens keep it in place.
      className="h-full min-h-0 flex-1 overflow-y-auto bg-background [--editor-toolbar-top:3.25rem] md:flex md:flex-col md:overflow-hidden md:[--editor-toolbar-top:0px]"
    >
      {/* Title Bar */}
      <motion.div 
        initial={false}
        animate={{ y: 0, opacity: 1 }}
        transition={{ delay: 0.1 }}
        className="max-md:contents md:flex md:flex-wrap md:items-start md:gap-x-3 md:gap-y-2 md:border-b md:bg-background/95 md:px-6 md:py-4 xl:flex-nowrap"
      >
        <div className="sticky top-0 z-20 flex h-13 items-center gap-1 bg-background px-2 md:static md:order-2 md:ml-auto md:h-auto md:bg-transparent md:px-0 xl:order-3">
          {/* Back button - mobile only */}
          <Button
            variant="ghost"
            size="icon"
            className="mr-auto size-10 shrink-0 md:hidden"
            aria-label="Back to notes"
            onClick={() => router.push("/notes")}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>

          {/* Fixed slot so status changes never shift the toolbar */}
          <div className="flex min-w-20 justify-end">
            {deviceSave ? (
              <span role="status" className="whitespace-nowrap text-xs text-muted-foreground">
                {deviceSave.failed ? "Can't save offline" : "Saved offline"}
              </span>
            ) : <SaveStatus status={autosave.status} retry={autosave.retry} savedLabel="Synced" quiet />}
          </div>
          {/* Tag assigner */}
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

          {/* Desktop: Individual buttons */}
          <div className="hidden md:flex items-center gap-1">
            {/* Pin button */}
            <Button
              variant="ghost"
              size="sm"
              className={`h-9 w-9 p-0 ${
                note.isPinned ? "text-amber-500" : "text-muted-foreground hover:text-foreground"
              }`}
              onClick={handleTogglePin}
              title={note.isPinned ? "Unpin note" : "Pin note"}
            >
              <Pin className={`h-4 w-4 transition-transform ${note.isPinned ? "fill-current scale-110" : ""}`} />
            </Button>

            {/* Version history button */}
            <Button
              variant="ghost"
              size="sm"
              className="h-9 w-9 p-0 text-muted-foreground hover:text-foreground"
              onClick={() => setShowVersions(true)}
              aria-label="Version history"
              title={historyLabel ? `Version history (${historyLabel})` : "Version history"}
            >
              <History className="h-4 w-4" />
            </Button>
          </div>

          {/* Mobile: Dropdown menu for actions */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="size-10 p-0 md:hidden text-muted-foreground hover:text-foreground"
                aria-label="Note options"
              >
                <MoreHorizontal className="h-5 w-5" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-48 *:min-h-10">
              <DropdownMenuItem onClick={handleTogglePin}>
                <Pin className={`h-4 w-4 mr-2 ${note.isPinned ? "fill-amber-500 text-amber-500" : ""}`} />
                {note.isPinned ? "Unpin note" : "Pin note"}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setShowVersions(true)}>
                <History className="h-4 w-4 mr-2" />
                Version history
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <ViewTransition name={`note-title-${noteId}`}><div className="px-4 pb-2 sm:px-6 md:order-3 md:w-full md:min-w-0 md:p-0 xl:order-1 xl:w-auto xl:flex-1">
          <TitleTextarea
            ref={titleRef}
            aria-label="Note title"
            value={title}
            disabled={restoring}
            onValueChange={(value) => { persistEdit(value, content); setTitle(value); }}
            onEnter={() => editorRef.current?.focus()}
            placeholder="Untitled"
            className="-mx-1 w-[calc(100%+0.5rem)] rounded-md border-none px-1 py-0.5 text-2xl leading-tight font-bold tracking-tight outline-none placeholder:text-muted-foreground/50"
          />
        </div></ViewTransition>

        {/* Holds its place while tag names load */}
        {(noteTags.length > 0 || (!tags && !!note.tagIds?.length)) && (
          <div className="flex min-h-9 flex-wrap items-center gap-1.5 px-4 pb-3 sm:px-6 md:order-1 md:min-w-0 md:flex-1 md:p-0 xl:order-2 xl:h-9 xl:flex-none">
            <AnimatePresence>
              {noteTags.map((tag, index) => {
                const color = tagColorProps(tag.color);
                return (
                  <motion.div
                    key={tag._id}
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0.8, opacity: 0 }}
                    className={cn("max-w-full", index > 1 && "xl:hidden")}
                  >
                    <Badge
                      className={cn("max-w-full shrink gap-0.5 px-2 py-0.5 text-xs text-white md:pr-0.5", color.className)}
                      style={color.style}
                    >
                      <span className="truncate xl:max-w-40">{tag.name}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${tag.name} tag`}
                        title={`Remove ${tag.name}`}
                        disabled={restoring}
                        onClick={() => void handleRemoveTag(tag._id)}
                        // Too small to tap on a phone, where the tag menu removes tags.
                        className="hidden rounded-full p-0.5 opacity-70 hover:bg-black/20 hover:opacity-100 focus-visible:opacity-100 disabled:pointer-events-none md:block"
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  </motion.div>
                );
              })}
            </AnimatePresence>
            {noteTags.length > 2 && (
              <span className="hidden text-xs text-muted-foreground xl:inline">
                +{noteTags.length - 2}
              </span>
            )}
          </div>
        )}
      </motion.div>

      {conflict && (
        <div role="alert" className="flex flex-wrap items-center gap-2 border-b px-4 py-2 text-sm">
          <span>This note changed on another device. Choose which version to keep.</span>
          <Button size="sm" variant="outline" onClick={() => void resolveConflict(false)}>Use other version</Button>
          <Button size="sm" variant="outline" onClick={() => void resolveConflict(true)}>Keep my version</Button>
        </div>
      )}

      {/* Rich Text Editor */}
      <motion.div 
        initial={false}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="md:min-h-0 md:flex-1 md:overflow-hidden"
      >
        <RichTextEditor
          ref={editorRef}
          content={content}
          editable={!restoring}
          onChange={handleContentChange}
          onImageUpload={handleImageUpload}
          onCreateTask={isAuthenticated && noteId && !note.isDeleted ? setTaskSelection : undefined}
          placeholder="Start writing... Use '/' for commands"
        />
      </motion.div>

      {noteId && taskSelection !== null && (
        <KanbanCardModal
          sourceNote={{ id: noteId, title, selection: taskSelection }}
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
    </motion.div>
  );
}
