"use client";

import { Fragment, useState } from "react";
import { FileText, GitBranch, Pencil, Square, StickyNote, Type } from "lucide-react";
import {
  resolvePlatformHotkey,
  useAppHotkeyList,
  useDefaultHotkeysOptions,
  useFormatForDisplay,
  useHotkey,
  type Hotkey,
  type HotkeyPlatform,
  type RegisteredAppHotkeyListItem,
} from "@tanstack/react-hotkeys";

import { describeShape, shapeLabel, type Shape } from "@/lib/canvas/model";
import type { CanvasEngine } from "@/lib/canvas/engine";
import { useCanvas } from "@/lib/canvas/use-canvas";
import { appHotkeys } from "@/lib/hotkeys";
import { cn } from "@/lib/utils";
import { DialogHotkeysScope } from "@/components/DialogHotkeysScope";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

const MAX_RESULTS = 60;
const LARGE_CLOSE =
  "[&>[data-slot=dialog-close]]:right-2.5 [&>[data-slot=dialog-close]]:top-2.5 [&>[data-slot=dialog-close]]:grid [&>[data-slot=dialog-close]]:size-10 [&>[data-slot=dialog-close]]:place-items-center";

export type CanvasDialog = "notes" | "find" | "shortcuts" | "clear";

interface CanvasNote {
  _id: string;
  title: string;
  searchText: string;
}

interface CanvasDialogsProps {
  engine: CanvasEngine;
  open: CanvasDialog | null;
  onClose: () => void;
  notes: CanvasNote[];
}

export function CanvasDialogs({ engine, open, onClose, notes }: CanvasDialogsProps) {
  const onOpenChange = (value: boolean) => {
    if (!value) onClose();
  };
  return (
    <>
      <Palette
        open={open === "notes"}
        onOpenChange={onOpenChange}
        title="Add a note"
        description="Place a preview on the canvas. It stays up to date with the original."
      >
        {(query) => (
          <NoteResults
            notes={notes}
            query={query}
            onSelect={(note) => {
              engine.embedNote({ id: note._id, title: note.title, preview: note.searchText });
              onClose();
            }}
          />
        )}
      </Palette>
      <Palette
        open={open === "find"}
        onOpenChange={onOpenChange}
        title="Find on this canvas"
        description="Jump to anything on this canvas."
      >
        {(query) => (
          <ShapeResults
            engine={engine}
            query={query}
            onSelect={(id) => {
              onClose();
              engine.focusShape(id);
            }}
          />
        )}
      </Palette>
      <ShortcutsDialog open={open === "shortcuts"} onOpenChange={onOpenChange} />
      <AlertDialog open={open === "clear"} onOpenChange={onOpenChange}>
        <AlertDialogContent>
          <DialogHotkeysScope name="canvas-clear">
            <AlertDialogTitle>Clear this canvas?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes everything on it. Undo can bring it back while the canvas stays open.
            </AlertDialogDescription>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={() => engine.clear()}>Clear canvas</AlertDialogAction>
            </AlertDialogFooter>
          </DialogHotkeysScope>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

interface PaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children: (query: string) => React.ReactNode;
}

function Palette({ open, onOpenChange, title, description, children }: PaletteProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-lg",
          // Start near the top on phones, above the keyboard.
          "max-sm:top-[max(1rem,env(safe-area-inset-top,0px))] max-sm:translate-y-0",
          LARGE_CLOSE,
        )}
      >
        <DialogHotkeysScope name="canvas-palette">
          <div className="px-5 pb-2 pt-5 pr-12">
            <DialogTitle className="text-base">{title}</DialogTitle>
            <DialogDescription className="mt-1.5">{description}</DialogDescription>
          </div>
          <PaletteSearch label={title}>{children}</PaletteSearch>
        </DialogHotkeysScope>
      </DialogContent>
    </Dialog>
  );
}

// Lives inside the dialog, so each opening starts a new search.
function PaletteSearch({ label, children }: { label: string; children: PaletteProps["children"] }) {
  const [query, setQuery] = useState("");
  return (
    <Command shouldFilter={false} className="bg-transparent">
      <CommandInput
        aria-label={label}
        placeholder="Search"
        value={query}
        onValueChange={setQuery}
        className="focus-visible:ring-0!"
      />
      <CommandList className="max-h-[min(50dvh,380px)] p-1">
        <CommandEmpty>Nothing matches.</CommandEmpty>
        <CommandGroup>{children(query.trim().toLowerCase())}</CommandGroup>
      </CommandList>
    </Command>
  );
}

function NoteResults({
  notes,
  query,
  onSelect,
}: {
  notes: CanvasNote[];
  query: string;
  onSelect: (note: CanvasNote) => void;
}) {
  return notes
    .filter((note) => !query || `${note.title} ${note.searchText}`.toLowerCase().includes(query))
    .slice(0, MAX_RESULTS)
    .map((note) => (
      <CommandItem
        key={note._id}
        value={note._id}
        onSelect={() => onSelect(note)}
        className="gap-3 rounded-lg px-3 py-2.5"
      >
        <FileText className="size-4 text-primary" />
        <span className="min-w-0">
          <span className="line-clamp-2 font-medium wrap-anywhere">{note.title || "Untitled"}</span>
          <span className="block truncate text-xs text-muted-foreground">{note.searchText.slice(0, 90)}</span>
        </span>
      </CommandItem>
    ));
}

const ICONS: Partial<Record<Shape["type"], typeof Square>> = {
  sticky: StickyNote,
  text: Type,
  noteEmbed: FileText,
  mindmapNode: GitBranch,
  freehand: Pencil,
};

function ShapeResults({
  engine,
  query,
  onSelect,
}: {
  engine: CanvasEngine;
  query: string;
  onSelect: (id: string) => void;
}) {
  const shapes = useCanvas(engine, (snapshot) => snapshot.shapes);
  const notes = engine.getNotes();
  const entries = shapes
    .filter((shape) => shape.type !== "connector" && shape.type !== "unknown")
    .map((shape) => ({
      shape,
      kind: describeShape(shape),
      label: (shape.type === "noteEmbed" && notes.get(shape.noteId)?.title) || shapeLabel(shape),
    }))
    .filter(({ kind, label }) => !query || `${label} ${kind}`.toLowerCase().includes(query))
    // Things with words in them are the ones people look for.
    .sort((a, b) => Number(!a.label) - Number(!b.label))
    .slice(0, MAX_RESULTS);
  return entries.map(({ shape, kind, label }) => {
    const Icon = ICONS[shape.type] ?? Square;
    return (
      <CommandItem
        key={shape.id}
        value={shape.id}
        onSelect={() => onSelect(shape.id)}
        className="gap-3 rounded-lg px-3 py-2.5"
      >
        <Icon className="size-4 text-primary" />
        <span className="line-clamp-2 min-w-0 wrap-anywhere">{label || kind}</span>
        {label && <span className="ml-auto shrink-0 text-xs text-muted-foreground">{kind}</span>}
      </CommandItem>
    );
  });
}

function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("max-h-[85dvh] overflow-y-auto rounded-2xl sm:max-w-3xl", LARGE_CLOSE)}>
        <DialogHotkeysScope name="canvas-shortcuts">
          <ShortcutsList onClose={() => onOpenChange(false)} />
        </DialogHotkeysScope>
      </DialogContent>
    </Dialog>
  );
}

interface ShortcutRow {
  name: string;
  description?: string;
  hotkeys: Hotkey[];
}

const SECTIONS = ["Move around", "Tools", "Edit"] as const;

function sectionOf(id: string): (typeof SECTIONS)[number] {
  if (id.startsWith("canvas.tool.")) return "Tools";
  if (/^canvas\.(panHold|zoom\.|find|fullWindow)/.test(id)) return "Move around";
  return "Edit";
}

// Built from the app's shortcut catalog, so the keys shown are the ones the user has set.
function ShortcutsList({ onClose }: { onClose: () => void }) {
  // The canvas's own `?` pauses while this dialog owns the keyboard, so the same keys close it here.
  const { platform, hotkey } = useDefaultHotkeysOptions();
  useHotkey(appHotkeys["help.shortcuts"], onClose, { scope: hotkey?.scope });
  const formatForDisplay = useFormatForDisplay();
  const items = useAppHotkeyList().filter((item) => item.appHotkey.scope === "canvas");
  const mod = formatForDisplay("Mod+A", { parts: true })[0];
  const option = formatForDisplay("Alt+A", { parts: true, useSymbols: { modifiers: false } })[0];
  const pointer: [action: string, how: string][] = [
    ["Pan", "Scroll, or drag empty space with a finger"],
    ["Zoom", `Pinch, or ${mod} and scroll`],
    ["Edit text", "Double click"],
    ["New text", "Double click empty space"],
    ["Duplicate", `${option} and drag`],
    ["Drag without snapping", `Hold ${mod}`],
  ];

  return (
    <>
      <DialogTitle>Canvas shortcuts</DialogTitle>
      <DialogDescription className="sr-only">Keyboard and pointer shortcuts for the canvas.</DialogDescription>
      <div className="grid gap-6 sm:grid-cols-3">
        {SECTIONS.map((section) => (
          <section key={section}>
            <h3 className="mb-2 text-sm font-semibold">{section}</h3>
            <dl className="space-y-2 text-sm">
              {shortcutRows(
                items.filter((item) => sectionOf(item.appHotkey.id) === section),
                platform,
              ).map((row) => (
                <div key={row.name}>
                  <dt className="text-muted-foreground">{row.name}</dt>
                  <dd className="font-medium">
                    {row.hotkeys.length === 0
                      ? "Not set"
                      : row.hotkeys.map((hotkey, index) => (
                          <Fragment key={index}>
                            {index > 0 && <span className="text-muted-foreground">, </span>}
                            <kbd className="font-sans">{formatForDisplay(hotkey, { sequenceSeparator: " then " })}</kbd>
                          </Fragment>
                        ))}
                    {row.description && (
                      <span className="block text-xs font-normal text-muted-foreground">{row.description}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
        <section className="sm:col-span-3">
          <h3 className="mb-2 text-sm font-semibold">Mouse and touch</h3>
          <dl className="grid gap-2 text-sm sm:grid-cols-3">
            {pointer.map(([action, how]) => (
              <div key={action}>
                <dt className="text-muted-foreground">{action}</dt>
                <dd className="font-medium">{how}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </>
  );
}

// One row per action, in catalog order, with every key bound to it.
function shortcutRows(items: RegisteredAppHotkeyListItem[], platform?: HotkeyPlatform): ShortcutRow[] {
  const rows = new Map<string, ShortcutRow>();
  for (const { appHotkey } of items) {
    const name = appHotkey.meta?.name ?? appHotkey.id;
    const row = rows.get(name) ?? { name, description: appHotkey.meta?.description, hotkeys: [] };
    const hotkey = resolvePlatformHotkey(appHotkey.hotkey, platform);
    if (hotkey) row.hotkeys.push(hotkey);
    rows.set(name, row);
  }
  return [...rows.values()];
}
