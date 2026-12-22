"use client";

import { usePreloadedAuthQuery } from "@convex-dev/better-auth/nextjs/client";

import { useDeferredValue, useState, useMemo, useRef, type ReactNode } from "react";
import type { Preloaded } from "convex/react";
import { useMutation } from "convex/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { DocumentLink } from "@/components/DocumentLink";
import { SearchResultTitle } from "@/components/SearchResultTitle";
import { CreateWorkspaceDialog } from "@/components/CreateWorkspaceDialog";
import { usePathname, useRouter } from "next/navigation";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { TagDot, TagFilter } from "@/components/TagManager";
import {
  Plus,
  Search,
  X,
  Trash2,
  FileText,
  Pin,
  Layers,
  ChevronDown,
  MoreHorizontal,
  Send,
  LayoutGrid,
  LayoutList,
  LayoutDashboard,
} from "lucide-react";
import { sendNoteToCanvas } from "@/lib/canvas/pending-notes";
import { getRelativeTime } from "@/lib/relative-time";
import { createNotesSearchIndex } from "@/lib/fuse";
import { motion, AnimatePresence } from "framer-motion";
import { appHotkeys } from "@/lib/hotkeys";
import { cn } from "@/lib/utils";
import type { PreloadedCanvases, PreloadedNotes, PreloadedTrashCount } from "@/lib/notes-data";
import { useTrashCount } from "@/lib/use-notes-queries";
import { useUndoDelete } from "@/lib/use-undo-delete";
import { useToast } from "@/components/ui/toast-notification";
import { useSearchableNotes } from "@/providers/note-text-provider";

const EMPTY: never[] = [];
const VIEW_MODES = [
  { mode: "list", label: "List", icon: LayoutList },
  { mode: "grid", label: "Grid", icon: LayoutGrid },
] as const;
const SECTION_LABEL =
  "flex min-h-8 items-center gap-2 px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground md:min-h-7";

interface SidebarProps {
  selectedNoteId: Id<"notes"> | null;
  selectedCanvasId: Id<"canvases"> | null;
  onNavigate: () => void;
  onSelectNote: (id: Id<"notes">) => void;
  onCreateNote: () => void;
  creatingNote: boolean;
  onOpenTrash: () => void;
  viewMode?: "list" | "grid";
  onViewModeChange?: (mode: "list" | "grid") => void;
  preloadedNotes: PreloadedNotes;
  preloadedTags: Preloaded<typeof api.tags.listTags>;
  preloadedCanvases: PreloadedCanvases;
  preloadedTrashCount: PreloadedTrashCount;
}

export function Sidebar({
  selectedNoteId,
  selectedCanvasId,
  onNavigate,
  onSelectNote,
  onCreateNote,
  creatingNote,
  onOpenTrash,
  viewMode = "list",
  onViewModeChange,
  preloadedNotes,
  preloadedTags,
  preloadedCanvases,
  preloadedTrashCount,
}: SidebarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  // Searching many notes is slow enough to hold up typing, so results follow just behind it.
  const query = useDeferredValue(searchQuery).trim();
  const searching = query !== "";
  const [selectedTagId, setSelectedTagId] = useState<Id<"tags"> | null>(null);
  const [canvasesExpanded, setCanvasesExpanded] = useState(true);

  const notes = useSearchableNotes(preloadedNotes);
  const tags = usePreloadedAuthQuery(preloadedTags) ?? EMPTY;
  const trashCount = useTrashCount(preloadedTrashCount);
  const canvases = usePreloadedAuthQuery(preloadedCanvases) ?? EMPTY;
  const tagsById = useMemo(() => {
    return new Map(tags.map((tag) => [tag._id, tag]));
  }, [tags]);

  const createCanvas = useMutation(api.canvases.createCanvas);
  const softDeleteNote = useMutation(api.notes.softDeleteNote);
  const notifyDeleted = useUndoDelete();
  const { error } = useToast();
  const togglePin = useMutation(api.notes.togglePin);

  const searchIndex = useMemo(() => {
    if (!searching) return null;
    return createNotesSearchIndex(
      notes.map((note) => ({
        _id: note._id,
        title: note.title || "Untitled",
        content: note.searchText,
        tags: note.tagIds?.map((id) => tagsById.get(id)?.name).filter((name) => name !== undefined),
        updatedAt: note.updatedAt,
      })),
    );
  }, [notes, tagsById, searching]);

  const filteredNotes = useMemo(() => {
    // Keep the search's order, which puts the best matches first.
    const result = searchIndex ? searchIndex.search(query).map(({ refIndex }) => notes[refIndex]) : notes;
    return selectedTagId ? result.filter((note) => note.tagIds?.includes(selectedTagId)) : result;
  }, [notes, query, searchIndex, selectedTagId]);

  function clearSearch() {
    setSearchQuery("");
    searchRef.current?.focus();
  }

  const pinnedNotes = filteredNotes.filter((note) => note.isPinned);
  const regularNotes = filteredNotes.filter((note) => !note.isPinned);

  async function handleCreateCanvas(title: string) {
    const canvasId = await createCanvas({ title });
    onNavigate();
    router.push(`/canvas/${canvasId}`);
  }

  function handleSendToCanvas(noteId: Id<"notes">, canvasId: Id<"canvases">) {
    sendNoteToCanvas(canvasId, noteId);
    onNavigate();
    router.push(`/canvas/${canvasId}`);
  }

  const handleDeleteNote = async (id: Id<"notes">) => {
    try {
      await softDeleteNote({ id });
      notifyDeleted("note", id);
      if (selectedNoteId === id) {
        const remaining = notes.filter((n) => n._id !== id);
        if (remaining.length > 0) onSelectNote(remaining[0]._id);
      }
    } catch (cause) {
      console.error("Failed to delete note:", cause);
      error("Could not delete note", "Please try again.");
    }
  };

  // Steps through the notes as listed, so search and tag filters apply.
  function selectAdjacentNote(direction: 1 | -1) {
    const listed = [...pinnedNotes, ...regularNotes];
    if (listed.length === 0) return;
    const index = listed.findIndex((note) => note._id === selectedNoteId);
    // From a note outside the list, start at whichever end comes first.
    const next = index === -1 ? (direction === 1 ? 0 : -1) : (index + direction) % listed.length;
    onSelectNote(listed.at(next)!._id);
  }

  const handleTogglePin = async (id: Id<"notes">) => {
    await togglePin({ id });
  };

  // Canvas pages keep their keys for the canvas.
  const onNotesPage = pathname.startsWith("/notes");
  useHotkey(
    appHotkeys["note.search"],
    () => {
      searchRef.current?.focus();
      searchRef.current?.select();
    },
    { enabled: onNotesPage },
  );
  useHotkey(appHotkeys["note.toggleView"], () => onViewModeChange?.(viewMode === "list" ? "grid" : "list"), {
    enabled: onNotesPage && !!onViewModeChange,
  });
  useHotkey(appHotkeys["note.next"], () => selectAdjacentNote(1), { enabled: onNotesPage });
  useHotkey(appHotkeys["note.prev"], () => selectAdjacentNote(-1), { enabled: onNotesPage });
  useHotkey(
    appHotkeys["note.trash"],
    () => {
      if (selectedNoteId) void handleDeleteNote(selectedNoteId);
    },
    { enabled: onNotesPage && selectedNoteId !== null },
  );

  function renderNoteItem(note: (typeof notes)[0]) {
    const selected = selectedNoteId === note._id;
    const noteTags = note.tagIds
      ?.map((tagId) => tagsById.get(tagId))
      .filter((tag): tag is NonNullable<typeof tag> => Boolean(tag));
    // Keep a matching tag visible when the rest collapse into the +N count.
    if (query && noteTags && noteTags.length > 2) {
      const term = query.toLowerCase();
      const index = noteTags.findIndex((tag) => tag.name.toLowerCase().includes(term));
      if (index >= 2) noteTags.unshift(...noteTags.splice(index, 1));
    }

    return (
      <div
        key={note._id}
        className={cn(
          "group flex items-start rounded-lg transition-colors",
          selected ? "bg-primary/10" : "hover:bg-muted/60",
        )}
      >
        <DocumentLink
          kind="note"
          id={note._id}
          onNavigate={onNavigate}
          aria-current={selected ? "page" : undefined}
          className="flex min-w-0 flex-1 items-start gap-2.5 rounded-lg py-2 pl-2 md:gap-2 md:py-1.5"
        >
          {note.isPinned ? (
            <Pin className="mt-0.5 size-4 shrink-0 fill-amber-500 text-amber-500 md:size-3.5" />
          ) : (
            <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground md:size-3.5" />
          )}
          <span className="min-w-0 flex-1">
            <SearchResultTitle
              title={note.title}
              content={note.searchText}
              query={query}
              className={cn(
                "line-clamp-2 text-sm font-medium leading-snug wrap-anywhere md:text-[13px]",
                selected && "text-primary",
              )}
            />
            <span suppressHydrationWarning className="mt-0.5 block text-xs text-muted-foreground md:text-[11px]">
              {getRelativeTime(note.updatedAt)}
            </span>
            {noteTags && noteTags.length > 0 && (
              <span className="mt-1.5 flex flex-wrap items-center gap-1">
                {noteTags.slice(0, 2).map((tag) => (
                  <span
                    key={tag._id}
                    className="inline-flex max-w-full items-center gap-1.5 rounded-full border bg-background px-2 py-0.5 text-xs text-muted-foreground md:text-[11px]"
                  >
                    <TagDot color={tag.color} />
                    <span className="wrap-anywhere">{tag.name}</span>
                  </span>
                ))}
                {noteTags.length > 2 && (
                  <span className="px-1 text-xs text-muted-foreground md:text-[11px]">+{noteTags.length - 2}</span>
                )}
              </span>
            )}
          </span>
        </DocumentLink>
        <div className="flex shrink-0 items-center transition-opacity md:pt-1 md:pr-1 md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100 pointer-coarse:opacity-100">
          <Button
            variant="ghost"
            size="sm"
            aria-label={`${note.isPinned ? "Unpin" : "Pin"} ${note.title || "Untitled"}`}
            className={cn(
              "hidden h-7 w-7 p-0 md:inline-flex",
              note.isPinned ? "text-amber-500" : "text-muted-foreground",
            )}
            onClick={() => handleTogglePin(note._id)}
          >
            <Pin className={cn("size-3.5", note.isPinned && "fill-current")} />
          </Button>

          <NoteMenu label={`More options for ${note.title || "Untitled"}`}>
            <DropdownMenuItem className="max-md:min-h-10" onClick={() => handleTogglePin(note._id)}>
              <Pin className={cn("mr-2 size-4", note.isPinned && "fill-current")} />
              {note.isPinned ? "Unpin" : "Pin to top"}
            </DropdownMenuItem>
            {canvases.length > 0 && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger className="max-md:min-h-10">
                  <Send className="mr-2 size-4" />
                  Send to Canvas
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="max-h-72 max-w-64 overflow-y-auto">
                  {canvases.map((canvas) => (
                    <DropdownMenuItem
                      key={canvas._id}
                      className="max-md:min-h-10"
                      onClick={() => handleSendToCanvas(note._id, canvas._id)}
                    >
                      <Layers className="mr-2 size-4 shrink-0" />
                      <span className="wrap-anywhere">{canvas.title}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => handleDeleteNote(note._id)}
              className="text-destructive focus:text-destructive max-md:min-h-10"
            >
              <Trash2 className="mr-2 size-4" />
              Move to Trash
            </DropdownMenuItem>
          </NoteMenu>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col md:h-full md:w-72 md:border-r md:bg-sidebar">
      <div className="shrink-0 space-y-3 border-b pb-3 md:space-y-2 md:pt-2 md:pb-2">
        <div className="relative mx-4 md:mx-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            placeholder="Search notes and tags"
            aria-label="Search notes"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDownCapture={(event) => {
              if (event.key === "Escape" && searchQuery && !event.nativeEvent.isComposing) {
                // Let a second Escape reach the mobile drawer.
                event.preventDefault();
                clearSearch();
              }
            }}
            className="h-11 rounded-xl bg-background pr-10 pl-9 md:h-9 md:rounded-lg"
          />
          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={clearSearch}
              className="absolute inset-y-0 right-0 grid aspect-square place-items-center rounded-lg text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          )}
        </div>

        {onViewModeChange && (
          <div
            role="group"
            aria-label="View mode"
            className="relative mx-4 grid grid-cols-2 rounded-xl bg-muted p-1 md:mx-2 md:rounded-lg"
          >
            <span
              aria-hidden="true"
              className={cn(
                "absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-background shadow-sm transition-transform duration-200 motion-reduce:transition-none md:rounded-md dark:bg-foreground/15",
                viewMode === "grid" && "translate-x-full",
              )}
            />
            {VIEW_MODES.map(({ mode, label, icon: Icon }) => (
              <button
                key={mode}
                type="button"
                aria-pressed={viewMode === mode}
                onClick={() => onViewModeChange(mode)}
                className={cn(
                  "relative flex h-9 items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors md:h-7 md:rounded-md md:text-xs",
                  viewMode === mode ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-4 md:size-3.5" />
                {label}
              </button>
            ))}
          </div>
        )}

        <TagFilter selectedTagId={selectedTagId} onSelectTag={setSelectedTagId} tags={tags} />
      </div>

      <ScrollArea className="flex-1 min-h-0 overflow-hidden [&_[data-slot=scroll-area-viewport]]:overscroll-contain [&_[data-slot=scroll-area-viewport]>div]:!block">
        <div className="px-2 pt-2 pb-4">
          {filteredNotes.length === 0 && (
            <div className="px-2 py-4 text-sm text-muted-foreground">
              <p role="status">{query || selectedTagId ? "No notes found" : "No notes yet"}</p>
              {(query || selectedTagId) && (
                <Button
                  variant="link"
                  className="px-0"
                  onClick={() => {
                    setSelectedTagId(null);
                    clearSearch();
                  }}
                >
                  Show all notes
                </Button>
              )}
            </div>
          )}

          {pinnedNotes.length > 0 && (
            <>
              <div className={SECTION_LABEL}>Pinned</div>
              <div className="space-y-0.5">{pinnedNotes.map(renderNoteItem)}</div>
            </>
          )}

          {regularNotes.length > 0 && (
            <>
              <div className={cn(SECTION_LABEL, pinnedNotes.length > 0 && "mt-3")}>Notes</div>
              <div className="space-y-0.5">{regularNotes.map(renderNoteItem)}</div>
            </>
          )}

          {canvases.length > 0 && (
            <>
              <button
                type="button"
                aria-expanded={canvasesExpanded}
                onClick={() => setCanvasesExpanded(!canvasesExpanded)}
                className={cn(SECTION_LABEL, "mt-3 w-full rounded-lg transition-colors hover:text-foreground")}
              >
                Canvases
                <span className="ml-auto tabular-nums">{canvases.length}</span>
                <ChevronDown
                  className={cn("size-3.5 transition-transform duration-200", !canvasesExpanded && "-rotate-90")}
                />
              </button>
              <AnimatePresence initial={false}>
                {canvasesExpanded && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="space-y-0.5">
                      {canvases.map((canvas) => {
                        const selected = selectedCanvasId === canvas._id;
                        return (
                          <DocumentLink
                            key={canvas._id}
                            kind="canvas"
                            id={canvas._id}
                            onNavigate={onNavigate}
                            aria-current={selected ? "page" : undefined}
                            className={cn(
                              "flex items-start gap-2.5 rounded-lg px-2 py-2 transition-colors md:gap-2 md:py-1.5",
                              selected ? "bg-primary/10" : "hover:bg-muted/60",
                            )}
                          >
                            <Layers className="mt-0.5 size-4 shrink-0 text-muted-foreground md:size-3.5" />
                            <span className="min-w-0 flex-1">
                              <span
                                className={cn(
                                  "line-clamp-2 text-sm font-medium leading-snug wrap-anywhere md:text-[13px]",
                                  selected && "text-primary",
                                )}
                              >
                                {canvas.title}
                              </span>
                              <span
                                suppressHydrationWarning
                                className="mt-0.5 block text-xs text-muted-foreground md:text-[11px]"
                              >
                                {getRelativeTime(canvas.updatedAt)}
                              </span>
                            </span>
                            {canvas.isPinned && (
                              <Pin className="mt-0.5 size-3.5 shrink-0 fill-amber-500 text-amber-500" />
                            )}
                          </DocumentLink>
                        );
                      })}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </>
          )}
        </div>
      </ScrollArea>

      <div className="shrink-0 space-y-1 border-t px-4 pt-3 pb-2 md:px-2 md:pt-2">
        <div className="grid grid-cols-2 gap-2">
          <Button
            onClick={onCreateNote}
            disabled={creatingNote}
            className="h-11 rounded-xl md:h-8 md:rounded-md md:text-xs"
          >
            <Plus className="size-4 md:size-3.5" />
            Note
          </Button>
          <CreateWorkspaceDialog kind="canvas" onCreate={handleCreateCanvas}>
            <Button variant="outline" className="h-11 rounded-xl md:h-8 md:rounded-md md:text-xs">
              <Layers className="size-4 md:size-3.5" />
              Canvas
            </Button>
          </CreateWorkspaceDialog>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="ghost"
            className="h-11 rounded-xl text-muted-foreground md:h-8 md:rounded-md md:text-xs"
            onClick={() => router.push("/kanban")}
          >
            <LayoutDashboard className="size-4 md:size-3.5" />
            Boards
          </Button>
          <Button
            variant="ghost"
            className="h-11 rounded-xl text-muted-foreground md:h-8 md:rounded-md md:text-xs"
            onClick={onOpenTrash}
          >
            <Trash2 className="size-4 md:size-3.5" />
            Trash
            {trashCount > 0 && <Badge variant="secondary">{trashCount}</Badge>}
          </Button>
        </div>
      </div>
    </div>
  );
}

interface NoteMenuProps {
  label: string;
  children: ReactNode;
}

function NoteMenu({ label, children }: NoteMenuProps) {
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        asChild
        // Radix opens on touch down, which would pop the menu up at the start of a scroll or swipe. Wait for the tap.
        onPointerDown={(event) => {
          if (event.pointerType !== "mouse") event.preventDefault();
        }}
        onClick={() => setOpen(true)}
      >
        <Button
          variant="ghost"
          size="sm"
          aria-label={label}
          className="h-11 w-10 p-0 text-muted-foreground md:h-7 md:w-7"
        >
          <MoreHorizontal className="size-4 md:size-3.5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}
