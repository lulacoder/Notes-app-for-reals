"use client";

import { useCallback, useMemo } from "react";
import { usePreloadedAuthQuery } from "@convex-dev/better-auth/nextjs/client";
import type { Preloaded } from "convex/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { defaultFilter, useCommandState } from "cmdk";
import { ArrowUpRight, FileText, LayoutDashboard, Pin, Tag, Trash2 } from "lucide-react";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { DialogHotkeysScope } from "@/components/DialogHotkeysScope";
import { SearchResultTitle } from "@/components/SearchResultTitle";
import { appHotkeys } from "@/lib/hotkeys";
import { getRelativeTime } from "@/lib/relative-time";
import type { PreloadedCanvases, PreloadedNotes } from "@/lib/notes-data";
import { scoreDocument } from "@/lib/quick-switcher-filter";
import { cn } from "@/lib/utils";
import { useNoteText, useSearchableNotes } from "@/providers/note-text-provider";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import styles from "./QuickSwitcher.module.css";

const EMPTY: never[] = [];

interface QuickSwitcherProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectNote: (id: Id<"notes">) => void;
  onSelectCanvas: (id: Id<"canvases">) => void;
  onOpenTrash?: () => void;
  preloadedNotes: PreloadedNotes;
  preloadedCanvases: PreloadedCanvases;
  preloadedTags: Preloaded<typeof api.tags.listTags>;
}

export function QuickSwitcher({
  open,
  onOpenChange,
  onSelectNote,
  onSelectCanvas,
  onOpenTrash,
  preloadedNotes,
  preloadedCanvases,
  preloadedTags,
}: QuickSwitcherProps) {
  const notes = useSearchableNotes(preloadedNotes);
  const { texts } = useNoteText();
  const canvases = usePreloadedAuthQuery(preloadedCanvases) ?? EMPTY;
  const tags = usePreloadedAuthQuery(preloadedTags) ?? EMPTY;
  const tagsById = useMemo(() => new Map(tags.map((tag) => [tag._id, tag.name])), [tags]);

  function tagNames(ids: Id<"tags">[] = []) {
    return ids.map((id) => tagsById.get(id)).filter((name) => name !== undefined);
  }

  const textByValue = useMemo(
    () => new Map(notes.map((note) => [`note:${note._id}`, note.searchText.toLowerCase()])),
    [notes],
  );
  // Documents pass their title, then their tags, as keywords. Actions have none.
  function filter(value: string, search: string, keywords: string[] = []) {
    const [title, ...tags] = keywords;
    if (title === undefined) return defaultFilter(value, search) ?? 0;
    return scoreDocument(title, tags, textByValue.get(value) ?? "", search);
  }

  const handleOpenTrash = useCallback(() => {
    onOpenTrash?.();
    onOpenChange(false);
  }, [onOpenTrash, onOpenChange]);

  return (
    <CommandDialog
      open={open}
      onOpenChange={onOpenChange}
      filter={filter}
      title="Search workspace"
      description="Search notes and canvases, or open recently deleted items."
      className={cn(
        "gap-0 rounded-2xl border-border/60 shadow-xl sm:max-w-xl",
        // Start near the top on phones, above the keyboard.
        "max-sm:top-[max(1rem,env(safe-area-inset-top,0px))] max-sm:translate-y-0",
        "[&_[data-slot=dialog-close]]:right-2.5 [&_[data-slot=dialog-close]]:top-2.5 [&_[data-slot=dialog-close]]:grid [&_[data-slot=dialog-close]]:size-10 [&_[data-slot=dialog-close]]:place-items-center [&_[data-slot=dialog-close]]:rounded-xl [&_[data-slot=dialog-close]]:hover:bg-accent",
        styles.palette,
      )}
    >
      {/* Owns the keyboard while open, so page shortcuts such as G-sequences don't fire behind it. */}
      <DialogHotkeysScope name="quick-switcher">
        <CloseSwitcherHotkey onClose={() => onOpenChange(false)} />
      </DialogHotkeysScope>
      <div className="px-5 pb-2 pt-5 pr-12">
        <p className="text-sm font-semibold text-foreground">Search workspace</p>
      </div>
      <CommandInput
        aria-label="Search notes, tags, and canvases"
        placeholder="Search notes, tags, and canvases"
        className="text-sm sm:text-base"
      />
      <CommandList className="max-h-[min(55vh,420px)] scroll-py-2 px-1 py-2">
        <CommandEmpty className="px-6 py-12 text-muted-foreground">
          No results found. Try a different search.
        </CommandEmpty>
        <CommandGroup heading="Notes">
          {notes.map((note) => (
            <DocumentResult
              // cmdk only scores new results, so a note whose text changes mid-search needs a new key.
              key={`${note._id}:${texts.get(note._id)?.updatedAt ?? `preview:${note.updatedAt}`}`}
              value={`note:${note._id}`}
              document={note}
              tags={tagNames(note.tagIds)}
              content={note.searchText}
              onSelect={() => {
                onSelectNote(note._id);
                onOpenChange(false);
              }}
            />
          ))}
        </CommandGroup>
        <CommandGroup heading="Canvases">
          {canvases.map((canvas) => (
            <DocumentResult
              key={canvas._id}
              value={`canvas:${canvas._id}`}
              document={canvas}
              tags={tagNames(canvas.tagIds)}
              onSelect={() => {
                onSelectCanvas(canvas._id);
                onOpenChange(false);
              }}
            />
          ))}
        </CommandGroup>
        <CommandGroup heading="Actions">
          <CommandItem
            value="open recently deleted trash"
            onSelect={handleOpenTrash}
            className="my-0.5 gap-3 rounded-xl px-3 py-2.5"
          >
            <span className="flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
              <Trash2 className="size-4" />
            </span>
            <span className="font-medium">Open recently deleted</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
      <div
        className="hidden items-center gap-3 border-t border-border/70 px-5 py-3 text-[11px] text-muted-foreground sm:flex"
        aria-hidden="true"
      >
        <span>
          <kbd className="rounded border bg-muted px-1.5 py-0.5">↑</kbd>{" "}
          <kbd className="rounded border bg-muted px-1.5 py-0.5">↓</kbd> to navigate
        </span>
        <span>
          <kbd className="rounded border bg-muted px-1.5 py-0.5">Enter</kbd> to open
        </span>
        <span className="ml-auto">
          <kbd className="rounded border bg-muted px-1.5 py-0.5">esc</kbd> to close
        </span>
      </div>
    </CommandDialog>
  );
}

interface DocumentResultProps {
  value: string;
  document: { title: string; updatedAt: number; isPinned?: boolean };
  tags: string[];
  content?: string;
  onSelect: () => void;
}

function DocumentResult({ value, document: item, tags, content, onSelect }: DocumentResultProps) {
  const title = item.title || "Untitled";
  return (
    <CommandItem
      value={value}
      keywords={[title, ...tags]}
      onSelect={onSelect}
      className="group my-0.5 gap-3 rounded-xl px-3 py-2.5"
    >
      {content !== undefined ? (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
          <FileText className="size-4" />
        </span>
      ) : (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-chart-2/15 text-chart-2">
          <LayoutDashboard className="size-4" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <SwitcherTitle title={title} content={content} />
        <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground wrap-anywhere">
          {getRelativeTime(item.updatedAt)}
          {tags.length > 0 && (
            <>
              <span aria-hidden="true"> · </span>
              <Tag className="mr-1 inline size-3! align-[-0.125em]" />
              {tags.join(", ")}
            </>
          )}
        </span>
      </span>
      {item.isPinned && <Pin className="size-4! text-amber-500" aria-label="Pinned" />}
      <ArrowUpRight
        className="hidden size-4 text-muted-foreground opacity-0 sm:block group-data-[selected=true]:opacity-100"
        aria-hidden="true"
      />
    </CommandItem>
  );
}

function SwitcherTitle({ title, content }: { title: string; content?: string }) {
  const query = useCommandState((state) => state.search);
  return (
    <SearchResultTitle
      title={title}
      content={content}
      query={query}
      className="line-clamp-3 font-medium wrap-anywhere sm:line-clamp-2"
    />
  );
}

// The page's search shortcut is suspended while this dialog owns the keyboard, so the same keys close it here.
function CloseSwitcherHotkey({ onClose }: { onClose: () => void }) {
  useHotkey(appHotkeys["nav.search"], onClose, {
    // The list uses Ctrl+K to move up and prevents it; the same press still closes the switcher.
    ignoreDefaultPrevented: false,
  });
  return null;
}
