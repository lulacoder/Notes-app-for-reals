// @vitest-environment jsdom
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { HotkeyManager, HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CanvasListPageClient } from "@/app/(dashboard)/(workspace)/canvas/CanvasListPageClient";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { CanvasEditor } from "@/components/CanvasEditor";
import { GlobalHotkeys } from "@/components/GlobalHotkeys";
import { KeyboardShortcutsDialog } from "@/components/KeyboardShortcuts";
import type { CanvasEngine } from "@/lib/canvas/engine";
import { appHotkeys } from "@/lib/hotkeys";
import { serializeShapes, type Shape } from "@/lib/canvas/model";
import { CUSTOM_HOTKEYS_STORAGE_KEY, KeyboardShortcutsProvider } from "@/providers/hotkeys-provider";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  back: vi.fn(),
  engine: null as CanvasEngine | null,
  canvases: [] as Array<{ _id: string; title: string }>,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/canvas/canvas-1",
  useRouter: () => ({ push: mocks.push, back: mocks.back, forward: vi.fn() }),
}));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }));
// The canvas's dialogs load lazily in the app.
vi.mock("next/dynamic", async () => {
  const { CanvasDialogs } = await import("@/components/canvas/CanvasDialogs");
  return { default: () => CanvasDialogs };
});
vi.mock("convex/react", () => ({ useMutation: () => vi.fn() }));
vi.mock("@convex-dev/better-auth/nextjs/client", () => ({ usePreloadedAuthQuery: () => mocks.canvases }));
vi.mock("@/components/CanvasCard", () => ({
  CanvasCard: ({ canvas }: { canvas: { title: string } }) => <p>{canvas.title}</p>,
}));
vi.mock("@/providers/notes-provider", () => ({ useNotesData: () => ({}) }));
vi.mock("@/lib/use-notes-queries", () => ({ useNoteSummaries: () => [] }));
vi.mock("@/components/ui/toast-notification", () => ({ useToast: () => ({ error: vi.fn() }) }));
vi.mock("@/lib/canvas/use-canvas-document", () => ({
  useCanvasDocument: () => ({
    status: "saved",
    retry: vi.fn(),
    conflict: false,
    recovered: false,
    loadingSaved: false,
    keepMine: vi.fn(),
    loadSaved: vi.fn(),
  }),
}));
// Keep hold of the editor's engine to check what the keys did.
vi.mock("@/lib/canvas/engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/canvas/engine")>();
  class Engine extends actual.CanvasEngine {
    constructor(shapes: Shape[]) {
      super(shapes);
      mocks.engine = this;
    }
  }
  return { ...actual, CanvasEngine: Engine };
});

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const box: Shape = {
  id: "a",
  type: "rectangle",
  x: 0,
  y: 0,
  width: 100,
  height: 100,
  stroke: "#000000",
  strokeWidth: 2,
  fill: "transparent",
};
const canvas = { _id: "canvas-1", title: "Plan", content: serializeShapes([box]) } as unknown as Doc<"canvases">;

let root: Root;
let container: HTMLDivElement;

function engine() {
  if (!mocks.engine) throw new Error("The canvas editor is not mounted");
  return mocks.engine;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.engine = null;
  mocks.canvases = [];
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  Object.assign(Element.prototype, {
    setPointerCapture() {},
    hasPointerCapture: () => false,
    releasePointerCapture() {},
  });
  const { jsdom } = globalThis as typeof globalThis & { jsdom: { window: { localStorage: Storage } } };
  vi.stubGlobal("localStorage", jsdom.window.localStorage);
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  HotkeyManager.resetInstance();
});

// The dashboard around a canvas: global shortcuts and their cheat sheet, the workspace, then the editor.
function Page({ children }: { children?: ReactNode }) {
  const [cheatSheet, setCheatSheet] = useState(false);
  return (
    <>
      <GlobalHotkeys isAdmin={false} onOpenShortcuts={() => setCheatSheet(true)} />
      <KeyboardShortcutsDialog open={cheatSheet} onOpenChange={setCheatSheet} isAdmin={false} />
      <button type="button" data-testid="sidebar">
        Sidebar
      </button>
      <HotkeysProvider scope="workspace">
        <CanvasEditor
          canvasId={"canvas-1" as Id<"canvases">}
          initialCanvas={canvas}
          title={<input aria-label="Canvas title" />}
        />
        {children}
      </HotkeysProvider>
    </>
  );
}

async function render() {
  await act(async () =>
    root.render(
      <KeyboardShortcutsProvider platform="mac">
        <Page />
      </KeyboardShortcutsProvider>,
    ),
  );
}

// Key events go where focus is, as they do in a browser.
async function press(key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
  await act(async () => (document.activeElement ?? document.body).dispatchEvent(event));
  // Released after the page has caught up, as a person would.
  const release = new KeyboardEvent("keyup", { key, bubbles: true, cancelable: true, ...init });
  await act(async () => (document.activeElement ?? document.body).dispatchEvent(release));
  return event;
}

// Focus moves, and focus that a closing dialog hands back, are seen before the next key.
async function focus(element: HTMLElement | null) {
  await act(async () => {
    if (element) element.focus();
    else (document.activeElement as HTMLElement | null)?.blur();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function pointer(type: string, x: number, y: number, init: PointerEventInit = {}) {
  const stage = container.querySelector("canvas")!.parentElement!;
  return act(async () => {
    stage.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        pointerId: 1,
        pointerType: "mouse",
        clientX: x,
        clientY: y,
        ...init,
      }),
    );
  });
}

function dialogTitles() {
  return [...document.querySelectorAll('[role="dialog"] h2')].map((heading) => heading.textContent);
}

describe("canvas shortcuts", () => {
  it("switches tools with single keys while the page has the keyboard", async () => {
    await render();
    await press("r", { code: "KeyR" });
    expect(engine().getSnapshot().tool).toBe("rectangle");
    await press("d", { code: "KeyD" });
    expect(engine().getSnapshot().tool).toBe("pen");

    // Focus elsewhere on the page, such as the sidebar, keeps its keys.
    const sidebar = container.querySelector<HTMLButtonElement>('[data-testid="sidebar"]')!;
    await focus(sidebar);
    await press("v", { code: "KeyV" });
    expect(engine().getSnapshot().tool).toBe("pen");
    await focus(null);
    await press("v", { code: "KeyV" });
    expect(engine().getSnapshot().tool).toBe("select");
  });

  it("deletes the selection and undoes it with Mod+Z", async () => {
    await render();
    const deleted = await press("Backspace", { code: "Backspace" });
    expect(engine().getShapes()).toHaveLength(1);
    expect(deleted.defaultPrevented).toBe(true);

    await act(async () => engine().select(["a"]));
    await press("Delete", { code: "Delete" });
    expect(engine().getShapes()).toEqual([]);
    await press("z", { code: "KeyZ", metaKey: true });
    expect(engine().getShapes()).toEqual([box]);
    await press("z", { code: "KeyZ", metaKey: true, shiftKey: true });
    expect(engine().getShapes()).toEqual([]);
  });

  it("steps back with Escape: gesture, then tool, then selection, then full window", async () => {
    await render();
    const editor = container.querySelector<HTMLElement>(".\\@container")!;

    // Keys don't change a drag halfway; Escape cancels it.
    await pointer("pointerdown", 50, 50, { altKey: true });
    await pointer("pointermove", 300, 300, { altKey: true });
    await press("r", { code: "KeyR" });
    expect(engine().getSnapshot().tool).toBe("select");
    await press("Escape", { code: "Escape" });
    await pointer("pointerup", 300, 300);
    expect(engine().getShapes()).toEqual([box]);
    expect(engine().getSnapshot().canUndo).toBe(false);

    await press("f", { code: "KeyF" });
    expect(editor.className).toContain("fixed");
    await press("p", { code: "KeyP" });
    await press("Escape", { code: "Escape" });
    expect(engine().getSnapshot().tool).toBe("select");
    await act(async () => engine().select(["a"]));
    await press("Escape", { code: "Escape" });
    expect(engine().getSnapshot().selection).toEqual([]);
    expect(editor.className).toContain("fixed");
    await press("Escape", { code: "Escape" });
    expect(editor.className).not.toContain("fixed");
  });

  it("opens the canvas's own shortcuts with ?, built from the user's bindings", async () => {
    localStorage.setItem(CUSTOM_HOTKEYS_STORAGE_KEY, JSON.stringify({ "canvas.tool.pen": "B" }));
    await render();
    await press("?", { code: "Slash", shiftKey: true });
    expect(dialogTitles()).toEqual(["Canvas shortcuts"]);
    const rows = [...document.querySelectorAll('[role="dialog"] dl > div')];
    const draw = rows.find((row) => row.querySelector("dt")?.textContent === "Draw");
    expect(draw?.querySelector("dd")?.textContent).toContain("B, D");
    const zoomIn = rows.find((row) => row.querySelector("dt")?.textContent === "Zoom in");
    expect(zoomIn?.querySelector("dd")?.textContent).toContain("+, =, ⌘ =");

    // The dialog owns the keyboard, and the same key closes it.
    await press("b", { code: "KeyB" });
    expect(engine().getSnapshot().tool).toBe("select");
    await press("?", { code: "Slash", shiftKey: true });
    expect(dialogTitles()).toEqual([]);
    await press("b", { code: "KeyB" });
    expect(engine().getSnapshot().tool).toBe("pen");

    // Away from the canvas, ? is the dashboard's cheat sheet again.
    await focus(container.querySelector<HTMLButtonElement>('[data-testid="sidebar"]'));
    await press("?", { code: "Slash", shiftKey: true });
    expect(dialogTitles()).toEqual(["Keyboard shortcuts"]);
  });

  it("leaves keys to text fields on the canvas", async () => {
    await render();
    await act(async () => engine().select(["a"]));
    const title = container.querySelector<HTMLInputElement>('input[aria-label="Canvas title"]')!;
    await focus(title);
    await press("r", { code: "KeyR" });
    await press("Backspace", { code: "Backspace" });
    await press("z", { code: "KeyZ", metaKey: true });
    await press("Escape", { code: "Escape" });
    expect(engine().getSnapshot()).toMatchObject({ tool: "select", selection: ["a"] });
    expect(engine().getShapes()).toEqual([box]);

    // Typing on the canvas itself.
    await focus(null);
    await act(async () => engine().place("sticky", { x: 300, y: 300 }));
    const text = container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Text"]')!;
    expect(document.activeElement).toBe(text);
    await press("r", { code: "KeyR" });
    await press("?", { code: "Slash", shiftKey: true });
    await press("Delete", { code: "Delete" });
    expect(engine().getSnapshot()).toMatchObject({ tool: "select" });
    expect(engine().getSnapshot().editing).not.toBeNull();
    expect(dialogTitles()).toEqual([]);
  });

  it("lets the G sequences navigate even though their second keys are canvas tools", async () => {
    await render();
    await press("g", { code: "KeyG" });
    await press("t", { code: "KeyT" });
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/trash");
    expect(engine().getSnapshot().tool).toBe("select");
    await press("t", { code: "KeyT" });
    expect(engine().getSnapshot().tool).toBe("text");

    // Going back isn't taken for panning, which uses Shift and the arrows alone.
    const view = engine().getView();
    await press("ArrowLeft", { code: "ArrowLeft", altKey: true, shiftKey: true });
    expect(mocks.back).toHaveBeenCalledOnce();
    expect(engine().getView()).toEqual(view);
  });

  it("adds a connected idea with Tab only when one can be added", async () => {
    await render();
    const tab = await press("Tab", { code: "Tab" });
    expect(tab.defaultPrevented).toBe(false);
    await act(async () => engine().place("mindmap", { x: 400, y: 400 }));
    await act(async () => engine().finishEditing());
    await focus(null);
    const added = await press("Tab", { code: "Tab" });
    expect(added.defaultPrevented).toBe(true);
    expect(
      engine()
        .getShapes()
        .filter((shape) => shape.type === "mindmapNode"),
    ).toHaveLength(2);
  });

  it("pans while Space is held", async () => {
    await render();
    // Pans in one step, without easing or gliding.
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    await act(async () => engine().select(["a"]));
    // Held: the key goes down and stays down.
    await act(async () => {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true }),
      );
    });
    await pointer("pointerdown", 50, 50);
    await pointer("pointermove", 200, 200);
    await pointer("pointerup", 200, 200);
    expect(engine().getShapes()).toEqual([box]);
    expect(engine().getView()).toMatchObject({ x: 150, y: 150 });
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent("keyup", { key: " ", code: "Space" }));
    });
    await pointer("pointerdown", 200, 200);
    await pointer("pointermove", 260, 260);
    await pointer("pointerup", 260, 260);
    expect(engine().getShapes()[0]).toMatchObject({ x: 60, y: 60 });
  });
});

describe("canvas list shortcuts", () => {
  function NoteShortcut({ onNewNote }: { onNewNote: () => void }) {
    useHotkey(appHotkeys["note.new"], onNewNote);
    return null;
  }

  async function renderList(onNewNote = vi.fn()) {
    await act(async () =>
      root.render(
        <KeyboardShortcutsProvider platform="mac">
          <HotkeysProvider scope="workspace">
            <NoteShortcut onNewNote={onNewNote} />
            <CanvasListPageClient />
          </HotkeysProvider>
        </KeyboardShortcutsProvider>,
      ),
    );
  }

  it("starts a new canvas instead of a note, even from the search field", async () => {
    mocks.canvases = [{ _id: "canvas-1", title: "Plan" }];
    const newNote = vi.fn();
    await renderList(newNote);
    const search = container.querySelector<HTMLInputElement>('input[aria-label="Search canvases"]')!;
    await press("/", { code: "Slash" });
    expect(document.activeElement).toBe(search);

    // macOS reports the character Option+Shift+N types.
    await press("˜", { code: "KeyN", altKey: true, shiftKey: true });
    expect(dialogTitles()).toEqual(["Create canvas"]);
    expect(newNote).not.toHaveBeenCalled();
    // The open dialog owns the keyboard, so the same keys don't close it.
    await press("˜", { code: "KeyN", altKey: true, shiftKey: true });
    expect(dialogTitles()).toEqual(["Create canvas"]);
  });

  it("only focuses search when there is a list to search", async () => {
    await renderList();
    const slash = await press("/", { code: "Slash" });
    expect(slash.defaultPrevented).toBe(false);
  });
});
