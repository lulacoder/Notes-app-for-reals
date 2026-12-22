"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";

import { useTheme } from "next-themes";
import {
  HotkeysProvider,
  useAppHotkeys,
  useFormatForDisplay,
  type HotkeysProviderOptions,
} from "@tanstack/react-hotkeys";
import {
  Download,
  Expand,
  Keyboard,
  Maximize,
  MoreHorizontal,
  Redo2,
  Search,
  Shrink,
  Trash2,
  Undo2,
} from "lucide-react";

import type { Doc, Id } from "@/convex/_generated/dataModel";
import { CanvasEngine } from "@/lib/canvas/engine";
import type { Viewport } from "@/lib/canvas/geometry";
import { describeShape, readShapes, serializeShapes, shapeLabel } from "@/lib/canvas/model";
import { onPendingNotes, takePendingNotes } from "@/lib/canvas/pending-notes";
import { exportImage } from "@/lib/canvas/render";
import { useCanvas } from "@/lib/canvas/use-canvas";
import { useCanvasDocument } from "@/lib/canvas/use-canvas-document";
import { cn } from "@/lib/utils";
import { useNoteText, useSearchableNotes } from "@/providers/note-text-provider";
import { useNotesData } from "@/providers/notes-provider";
import { CanvasDock } from "@/components/canvas/CanvasDock";
import { SURFACE, ToolButton } from "@/components/canvas/CanvasControls";
import type { CanvasDialog } from "@/components/canvas/CanvasDialogs";
import { CanvasHotkeys } from "@/components/canvas/CanvasHotkeys";
import { CanvasNavigator } from "@/components/canvas/CanvasNavigator";
import { CanvasTextEditor } from "@/components/canvas/CanvasTextEditor";
import { SelectionBar } from "@/components/canvas/SelectionBar";
import { SaveStatus } from "@/components/SaveStatus";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/components/ui/toast-notification";

const CanvasDialogs = dynamic(
  () => import("@/components/canvas/CanvasDialogs").then((module) => module.CanvasDialogs),
  { ssr: false },
);

const CLIPBOARD_TYPE = "application/x-noteworthy-canvas";
const TEXT_FIELD = 'input, textarea, select, [contenteditable="true"]';
// Canvas shortcuts leave every key to text fields, Mod chords and Escape included, as typing
// on the canvas and in its title always has.
const CANVAS_HOTKEY_DEFAULTS: HotkeysProviderOptions = { hotkey: { ignoreInputs: true } };

interface CanvasEditorProps {
  canvasId: Id<"canvases">;
  initialCanvas: Doc<"canvases">;
  // The page's own controls, placed in the canvas's floating bars.
  title?: ReactNode;
  actions?: ReactNode;
  menuItems?: ReactNode;
}

export function CanvasEditor({ canvasId, initialCanvas, title, actions, menuItems }: CanvasEditorProps) {
  const [engine] = useState(() => new CanvasEngine(readShapes(initialCanvas.content)));
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const scene = useRef<HTMLCanvasElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const [dialog, setDialog] = useState<CanvasDialog | null>(null);
  const [dialogsNeeded, setDialogsNeeded] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const router = useRouter();
  const { error: showError } = useToast();
  const dark = useTheme().resolvedTheme === "dark";
  const shortcutsKey = useAppHotkeys()["help.shortcuts"].hotkey;
  const formatForDisplay = useFormatForDisplay();
  const { preloadedNotes } = useNotesData();
  const notes = useSearchableNotes(preloadedNotes);
  const { failed: noteTextFailed } = useNoteText();
  const notesById = useMemo(
    () =>
      new Map(
        notes.map((note) => [
          note._id as string,
          { title: note.title, preview: note.searchText.slice(0, 600), hasText: note.hasText },
        ]),
      ),
    [notes],
  );

  // Recovers unsaved work before the canvas is first painted.
  const doc = useCanvasDocument(engine, canvasId, initialCanvas.content);

  useEffect(() => engine.setDark(dark), [engine, dark]);
  useEffect(() => engine.setNotes(notesById), [engine, notesById]);
  useEffect(() => {
    if (!stage.current || !scene.current || !overlay.current) return;
    return engine.attach({
      host: stage.current,
      scene: scene.current,
      overlay: overlay.current,
      view: readView(canvasId),
      onView: (view) => writeView(canvasId, view),
      onOpenNote: (id) => router.push(`/notes/${id}`),
    });
  }, [engine, canvasId, router]);

  // Notes sent from the sidebar.
  useEffect(() => {
    function take() {
      // An embed saves a preview of the note's text, so wait for the text to load.
      const { ready, waiting } = takePendingNotes(canvasId, (id) => notesById.get(id)?.hasText ?? true);
      for (const id of ready) {
        const note = notesById.get(id);
        if (note) engine.embedNote({ id, title: note.title, preview: note.preview });
        else showError("Could not add note", "This note is no longer available.");
      }
      if (waiting.length && noteTextFailed)
        showError("Could not add note yet", "Its text hasn't loaded. It will be added once it does.");
    }
    take();
    return onPendingNotes(take);
  }, [engine, canvasId, notesById, noteTextFailed, showError]);

  function openDialog(next: CanvasDialog) {
    setDialogsNeeded(true);
    setDialog(next);
  }

  useEffect(() => {
    // Copy and paste work anywhere on the canvas page, outside of fields, menus, and dialogs.
    // These are clipboard events, not key presses, so hotkeys don't cover them.
    function belongsHere(target: EventTarget | null): target is HTMLElement {
      const editor = root.current;
      if (!editor || editor.closest("[inert]") || editor.checkVisibility?.() === false) return false;
      if (!(target instanceof HTMLElement) || target.closest(TEXT_FIELD)) return false;
      if (target === document.body)
        return !document.querySelector('[role="dialog"], [role="alertdialog"], [role="menu"]');
      return editor.contains(target);
    }

    function copy(event: ClipboardEvent) {
      if (!belongsHere(event.target) || window.getSelection()?.toString()) return;
      const shapes = engine.rememberCopy();
      if (!shapes.length) return;
      event.preventDefault();
      event.clipboardData?.setData(CLIPBOARD_TYPE, serializeShapes(shapes));
      event.clipboardData?.setData("text/plain", shapes.map(shapeLabel).filter(Boolean).join("\n"));
      if (event.type === "cut") engine.deleteSelection();
    }

    function paste(event: ClipboardEvent) {
      if (!belongsHere(event.target) || !event.clipboardData) return;
      const content = event.clipboardData.getData(CLIPBOARD_TYPE);
      const text = event.clipboardData.getData("text/plain");
      if (!content && !text.trim()) return;
      event.preventDefault();
      if (content) engine.paste(readShapes(content));
      else engine.pasteText(text);
    }

    document.addEventListener("copy", copy);
    document.addEventListener("cut", copy);
    document.addEventListener("paste", paste);
    return () => {
      document.removeEventListener("copy", copy);
      document.removeEventListener("cut", copy);
      document.removeEventListener("paste", paste);
    };
  }, [engine]);

  // Drag a note in from the sidebar.
  function dropNote(event: React.DragEvent) {
    const id = /\/notes\/([^/?#\s]+)/.exec(event.dataTransfer.getData("text/uri-list"))?.[1];
    const note = id && notesById.get(id);
    if (!id || !note) return;
    event.preventDefault();
    engine.embedNote({ id, ...note }, engine.worldAt(event));
  }

  function exportCanvas() {
    const content = engine.getContent();
    const image = content && exportImage(engine.getShapes(), content, dark, notesById);
    if (!image) return showError("Nothing to export", "Add an idea to the canvas first.");
    const link = document.createElement("a");
    link.download = `${initialCanvas.title.replace(/[^a-z0-9_-]/gi, "-") || "canvas"}.png`;
    link.href = image.toDataURL("image/png");
    link.click();
  }

  return (
    // Its shortcuts win over the dashboard's, such as `?`, while it has the keyboard.
    <HotkeysProvider scope="canvas" enabled={!doc.loadingSaved} defaultOptions={CANVAS_HOTKEY_DEFAULTS}>
      <div
        ref={root}
        className={cn(
          "@container flex min-h-0 min-w-0 select-none flex-col overflow-hidden bg-background",
          expanded ? "fixed inset-0 z-40" : "absolute inset-0",
        )}
        inert={doc.loadingSaved}
        aria-busy={doc.loadingSaved}
      >
        <div
          ref={stage}
          className="absolute inset-0 touch-none bg-[#fbfaf8] dark:bg-[#0d0e13]"
          onDragOver={(event) => {
            if (event.dataTransfer.types.includes("text/uri-list")) event.preventDefault();
          }}
          onDrop={dropNote}
        >
          <canvas
            ref={scene}
            tabIndex={0}
            role="application"
            aria-label={
              shortcutsKey
                ? `Canvas. Press ${formatForDisplay(shortcutsKey, { useSymbols: false })} for shortcuts, or use Find to list everything on it.`
                : "Canvas. Use Find to list everything on it."
            }
            className="absolute inset-0 size-full outline-none focus-visible:ring-0!"
          />
          <canvas ref={overlay} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
        </div>

        <EmptyHint engine={engine} onEmbed={() => openDialog("notes")} />
        <CanvasTextEditor engine={engine} dark={dark} onDone={() => scene.current?.focus({ preventScroll: true })} />
        <SelectionBar engine={engine} />
        <SelectionStatus engine={engine} />

        <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between gap-2 p-3">
          {title ? (
            <div
              className={cn(
                SURFACE,
                "pointer-events-auto flex min-h-11 min-w-0 flex-1 items-center px-1 py-0.5 @lg:max-w-sm @lg:flex-none",
              )}
            >
              {title}
            </div>
          ) : (
            <span />
          )}
          <span
            className={cn(
              "pointer-events-auto flex h-11 items-center @3xl:ml-auto",
              doc.status !== "error" && "hidden @3xl:flex",
            )}
          >
            <SaveStatus status={doc.status} retry={doc.retry} quiet />
          </span>
          <div className={cn(SURFACE, "pointer-events-auto flex h-11 shrink-0 items-center gap-0.5 px-1")}>
            <HistoryButtons engine={engine} />
            {actions}
            <ToolButton
              label={expanded ? "Exit full window" : "Full window"}
              shortcut="canvas.fullWindow"
              tip="bottom"
              className="hidden @lg:grid"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? <Shrink size={16} /> : <Expand size={16} />}
            </ToolButton>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <ToolButton label="Canvas options" tip="none">
                  <MoreHorizontal size={17} />
                </ToolButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                sideOffset={8}
                className="w-52 max-md:**:[[role=menuitem]]:min-h-10"
                onCloseAutoFocus={(event) => event.preventDefault()}
              >
                <DropdownMenuItem onSelect={() => openDialog("find")}>
                  <Search size={15} />
                  Find on canvas
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={engine.fitContent}>
                  <Maximize size={15} />
                  Fit everything
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={exportCanvas}>
                  <Download size={15} />
                  Export as image
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => openDialog("shortcuts")}>
                  <Keyboard size={15} />
                  Shortcuts
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {menuItems}
                <DropdownMenuItem onSelect={() => openDialog("clear")}>
                  <Trash2 size={15} />
                  Clear canvas
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {doc.conflict ? (
          <div
            role="alert"
            className={cn(
              SURFACE,
              "absolute inset-x-3 top-21 z-20 mx-auto flex w-fit max-w-[calc(100%-1.5rem)] flex-wrap items-center justify-center gap-2 px-4 py-2 text-sm",
            )}
          >
            <span role="status">
              {doc.loadingSaved
                ? "Loading the saved version..."
                : "This canvas changed in another tab. Your draft is kept."}
            </span>
            <Button size="sm" variant="outline" onClick={doc.keepMine}>
              Keep my edits
            </Button>
            <Button size="sm" variant="ghost" onClick={() => void doc.loadSaved()}>
              Load saved version
            </Button>
          </div>
        ) : (
          doc.recovered && (
            <p
              role="status"
              className={cn(
                SURFACE,
                "pointer-events-none absolute inset-x-3 top-21 z-20 mx-auto w-fit px-4 py-2 text-sm text-muted-foreground",
              )}
            >
              Recovered unsaved edits from this tab.
            </p>
          )
        )}

        <CanvasNavigator engine={engine} dark={dark} />
        <CanvasDock engine={engine} onEmbed={() => openDialog("notes")} />
        {dialogsNeeded && <CanvasDialogs engine={engine} open={dialog} onClose={() => setDialog(null)} notes={notes} />}
        <CanvasHotkeys
          engine={engine}
          root={root}
          onFind={() => openDialog("find")}
          onShortcuts={() => openDialog("shortcuts")}
          onToggleFullWindow={() => setExpanded((value) => !value)}
          onLeaveFullWindow={() => setExpanded(false)}
        />
      </div>
    </HotkeysProvider>
  );
}

function HistoryButtons({ engine }: { engine: CanvasEngine }) {
  const canUndo = useCanvas(engine, (snapshot) => snapshot.canUndo);
  const canRedo = useCanvas(engine, (snapshot) => snapshot.canRedo);
  return (
    <>
      <ToolButton label="Undo" shortcut="canvas.undo" tip="bottom" disabled={!canUndo} onClick={engine.undo}>
        <Undo2 size={16} />
      </ToolButton>
      <ToolButton
        label="Redo"
        shortcut="canvas.redo"
        tip="bottom"
        disabled={!canRedo}
        className="hidden @md:grid"
        onClick={engine.redo}
      >
        <Redo2 size={16} />
      </ToolButton>
    </>
  );
}

// Say what is selected, since the canvas itself cannot be read aloud.
function SelectionStatus({ engine }: { engine: CanvasEngine }) {
  const selection = useCanvas(engine, (snapshot) => snapshot.selection);
  const shape = selection.length === 1 ? engine.getShape(selection[0]) : undefined;
  const label = shape && shapeLabel(shape);
  return (
    <span role="status" className="sr-only">
      {shape
        ? `${describeShape(shape)}${label ? `: ${label.slice(0, 80)}` : ""} selected`
        : selection.length > 1
          ? `${selection.length} objects selected`
          : ""}
    </span>
  );
}

function EmptyHint({ engine, onEmbed }: { engine: CanvasEngine; onEmbed: () => void }) {
  const empty = useCanvas(
    engine,
    (snapshot) =>
      snapshot.shapes.length === 0 && snapshot.editing === null && !snapshot.busy && snapshot.tool === "select",
  );
  if (!empty) return null;
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-8 text-center animate-in fade-in duration-300 motion-reduce:animate-none">
      <h2 className="text-2xl font-semibold tracking-tight">Start anywhere</h2>
      <p className="mt-2 max-w-xs text-sm text-muted-foreground">
        Double click to type, paste some text, or drag a note in from the sidebar.
      </p>
      <div className="pointer-events-auto mt-5 flex flex-wrap justify-center gap-2">
        <Button size="sm" onClick={() => engine.place("sticky")}>
          Add a sticky note
        </Button>
        <Button size="sm" variant="outline" onClick={onEmbed}>
          Add a note
        </Button>
      </div>
    </div>
  );
}

function viewKey(canvasId: string) {
  return `noteworthy:canvas-view:${canvasId}`;
}

// Come back to the same spot on this device.
function readView(canvasId: string): Viewport | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(viewKey(canvasId)) ?? "null");
    if (!value || typeof value !== "object") return null;
    const { x, y, zoom } = value as Record<string, unknown>;
    if (typeof x !== "number" || typeof y !== "number" || typeof zoom !== "number" || !(zoom > 0)) return null;
    return { x, y, zoom };
  } catch {
    return null;
  }
}

function writeView(canvasId: string, { x, y, zoom }: Viewport) {
  try {
    localStorage.setItem(viewKey(canvasId), JSON.stringify({ x: Math.round(x), y: Math.round(y), zoom }));
  } catch {
    // The view is a convenience. Losing it is fine.
  }
}
