// @vitest-environment jsdom
import { act, lazy, Suspense, type ComponentType, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

import type { Editor } from "@tiptap/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { HotkeyManager, HotkeysProvider } from "@tanstack/react-hotkeys";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CreateWorkspaceDialog } from "@/components/CreateWorkspaceDialog";
import { GlobalHotkeys } from "@/components/GlobalHotkeys";
import { NoteEditor } from "@/components/NoteEditor";
import { QuickSwitcher } from "@/components/QuickSwitcher";
import { Sidebar } from "@/components/Sidebar";
import { WorkspaceTrash } from "@/components/WorkspaceTrash";
import { RichTextEditor } from "@/components/editor";
import { Button } from "@/components/ui/button";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { KeyboardShortcutsProvider } from "@/providers/hotkeys-provider";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  mutate: vi.fn(),
  pathname: "/notes",
  queries: {} as Record<string, unknown>,
  notes: [] as Array<{
    _id: string;
    title: string;
    searchText: string;
    updatedAt: number;
    isPinned?: boolean;
    tagIds?: string[];
  }>,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: mocks.push, back: vi.fn(), forward: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }));
// Loads lazily loaded components for real, like next/dynamic does in the browser.
vi.mock("next/dynamic", () => ({
  default: (load: () => Promise<ComponentType<Record<string, unknown>>>) => {
    const Component = lazy(async () => ({ default: await load() }));
    return function Dynamic(props: Record<string, unknown>) {
      return (
        <Suspense fallback={null}>
          <Component {...props} />
        </Suspense>
      );
    };
  },
}));
vi.mock("convex/react", () => ({
  useQuery: (reference: FunctionReference<"query">, args: unknown) =>
    args === "skip" ? undefined : mocks.queries[getFunctionName(reference)],
  useMutation: (reference: FunctionReference<"mutation">) => (args: unknown) =>
    mocks.mutate(getFunctionName(reference), args),
  useConvex: () => ({ prewarmQuery: vi.fn() }),
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
  useConvexConnectionState: () => ({ isWebSocketConnected: true }),
}));
vi.mock("@convex-dev/better-auth/nextjs/client", () => ({
  usePreloadedAuthQuery: (query: string) => mocks.queries[query] ?? [],
}));
vi.mock("@/lib/use-notes-queries", () => ({ useNoteSummaries: () => mocks.notes, useTrashCount: () => 0 }));
vi.mock("@/lib/use-undo-delete", () => ({ useUndoDelete: () => vi.fn() }));
vi.mock("@/lib/use-image-upload", () => ({ useImageUpload: () => ({ uploadImage: vi.fn() }) }));
vi.mock("@/components/ui/toast-notification", () => ({
  useToast: () => ({ toast: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));
// Stands in for the task dialog, which has its own tests.
vi.mock("@/components/kanban/KanbanCardModal", () => ({
  KanbanCardModal: ({ sourceNote }: { sourceNote: { selection: string } }) => (
    <div role="dialog" data-testid="task-dialog">
      {sourceNote.selection}
    </div>
  ),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let container: HTMLDivElement;

const NOTE_ID = "note-1" as Id<"notes">;
const NOTE = {
  _id: NOTE_ID,
  _creationTime: 0,
  userId: "user-1",
  title: "Plans",
  content: "<p>Call the plumber</p><p>Buy paint</p>",
  isPinned: false,
  isDeleted: false,
  tagIds: [],
  createdAt: 0,
  updatedAt: 0,
} as unknown as Doc<"notes">;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.pathname = "/notes";
  mocks.notes = [];
  mocks.queries = { "notes:getNote": NOTE, "tags:listTags": [], "versions:listVersions": [] };
  mocks.mutate.mockReset().mockResolvedValue(undefined);
  // Node's global localStorage can shadow jsdom's browser storage.
  const { jsdom } = globalThis as typeof globalThis & { jsdom: { window: { localStorage: Storage } } };
  vi.stubGlobal("localStorage", jsdom.window.localStorage);
  // TipTap measures text, which jsdom doesn't lay out.
  document.elementFromPoint ??= () => null;
  Range.prototype.getClientRects ??= () =>
    ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  document.body.innerHTML = "";
  localStorage.clear();
  vi.unstubAllGlobals();
  HotkeyManager.resetInstance();
});

async function render(children: ReactNode) {
  await act(async () =>
    root.render(
      <KeyboardShortcutsProvider platform="mac">
        {/* The workspace layout's scope, which notes shortcuts are declared in. */}
        <HotkeysProvider scope="workspace">{children}</HotkeysProvider>
      </KeyboardShortcutsProvider>,
    ),
  );
}

async function press(
  key: string,
  init: KeyboardEventInit = {},
  target: Element = document.activeElement ?? document.body,
) {
  let event!: KeyboardEvent;
  await act(async () => {
    event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    target.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true, cancelable: true, ...init }));
  });
  return event;
}

// TipTap moves focus on the next animation frame.
async function nextFrame() {
  await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
}

// macOS reports the character Option+Shift types, so these pass the physical key too.
const altShift = (code: string) => ({ code, altKey: true, shiftKey: true });

function renderSidebar(
  props: {
    onViewModeChange?: (mode: "list" | "grid") => void;
    onSelectNote?: (id: Id<"notes">) => void;
    selectedNoteId?: Id<"notes"> | null;
  } = {},
) {
  const preloaded = {} as never;
  return render(
    <>
      <Sidebar
        selectedNoteId={props.selectedNoteId ?? null}
        selectedCanvasId={null}
        onNavigate={vi.fn()}
        onSelectNote={props.onSelectNote ?? vi.fn()}
        onCreateNote={vi.fn()}
        creatingNote={false}
        onOpenTrash={vi.fn()}
        viewMode="list"
        onViewModeChange={props.onViewModeChange}
        preloadedNotes={preloaded}
        preloadedTags={"tags:listTags" as never}
        preloadedCanvases={preloaded}
        preloadedTrashCount={preloaded}
      />
      <textarea data-testid="typing" />
    </>,
  );
}

async function renderEditor() {
  // Load the lazily loaded dialogs up front, as in a warm browser.
  await Promise.all([import("@/components/VersionHistory"), import("@/components/kanban/KanbanCardModal")]);
  await render(
    <>
      <GlobalHotkeys isAdmin={false} onOpenShortcuts={vi.fn()} />
      <NoteEditor noteId={NOTE_ID} initialNote={NOTE} />
    </>,
  );
  const element = container.querySelector<HTMLElement & { editor?: Editor }>(".tiptap");
  if (!element?.editor) throw new Error("Missing rich text editor");
  return { element, editor: element.editor };
}

function versionHistory() {
  return document.querySelector('[role="dialog"][aria-label="Version history"]');
}

describe("workspace search", () => {
  beforeEach(() => {
    mocks.queries["tags:listTags"] = [{ _id: "tag-1", name: "Travel", color: "bg-blue-500" }];
    mocks.notes = [
      {
        _id: NOTE_ID,
        title: "Plans",
        searchText: "Intro ".repeat(40) + "Bring a C++ book",
        updatedAt: 0,
        tagIds: ["tag-1"],
      },
      { _id: "note-2", title: "Groceries", searchText: "Eggs", updatedAt: 0 },
    ];
  });

  async function search(input: HTMLInputElement, value: string) {
    await act(async () => {
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  }

  it("shows a literal excerpt and clears just the query on Escape or click", async () => {
    mocks.queries["tags:listTags"] = [
      { _id: "tag-2", name: "Reading", color: "bg-blue-500" },
      { _id: "tag-3", name: "Work", color: "bg-blue-500" },
      { _id: "tag-1", name: "Travel", color: "bg-blue-500" },
    ];
    mocks.notes[0].tagIds = ["tag-2", "tag-3", "tag-1"];
    await renderSidebar();
    const input = container.querySelector<HTMLInputElement>('[aria-label="Search notes"]')!;
    await search(input, "  c++  ");
    expect(container.querySelector("mark")?.textContent).toBe("C++");
    expect(container.querySelector("a")?.textContent).toContain("Bring a C++ book");
    expect(container.textContent).not.toContain("Intro ".repeat(10));
    expect((await press("Escape")).defaultPrevented).toBe(true);
    expect(input.value).toBe("");
    expect(container.querySelector("mark")).toBeNull();
    expect((await press("Escape")).defaultPrevented).toBe(false);

    expect(container.querySelector("a")?.textContent).not.toContain("Travel");
    await search(input, "travel");
    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(container.querySelector("a")?.textContent).toContain("Plans");
    expect(container.querySelector("a")?.textContent).toContain("Travel");
    await act(async () => container.querySelector<HTMLButtonElement>('[aria-label="Clear search"]')!.click());
    expect(document.activeElement).toBe(input);
    expect(container.querySelectorAll("a")).toHaveLength(2);
  });

  it("lists the best matches first, with pinned notes still on top", async () => {
    mocks.notes = [
      { _id: "pinned", title: "Goals", searchText: "Stay within budget", updatedAt: 1, isPinned: true },
      { _id: "recent", title: "Meeting notes", searchText: "We discussed the budget", updatedAt: 3 },
      { _id: "exact", title: "Budget", searchText: "Numbers for next year", updatedAt: 2 },
    ];
    await renderSidebar();
    await search(container.querySelector<HTMLInputElement>('[aria-label="Search notes"]')!, "budget");
    const links = [...container.querySelectorAll("a")].map((link) => link.getAttribute("href"));
    expect(links).toEqual(["/notes/pinned", "/notes/exact", "/notes/recent"]);
  });

  it("keeps whole words at both ends of a search excerpt", async () => {
    mocks.notes[0].searchText =
      "Weekend in Lisbon Book the hotel near the river. Check the train schedule before Friday. Remember to reserve seats for the afternoon departure from Lisbon.";
    await renderSidebar();
    await search(container.querySelector<HTMLInputElement>('[aria-label="Search notes"]')!, "train");
    const highlight = container.querySelector("mark");
    expect(highlight?.textContent).toBe("train");
    expect(highlight?.parentElement?.textContent).toBe(
      "…near the river. Check the train schedule before Friday. Remember to reserve seats for the afternoon…",
    );
  });

  it("omits long URLs that cross the preview edges", async () => {
    const url = "https://example.com/" + "a".repeat(120);
    mocks.notes[0].searchText = `${url} Check the train schedule ${url}`;
    await renderSidebar();
    await search(container.querySelector<HTMLInputElement>('[aria-label="Search notes"]')!, "train");
    expect(container.querySelector("mark")?.parentElement?.textContent).toBe("…Check the train schedule…");
  });

  it("resets the query and tag together from an empty result", async () => {
    await renderSidebar();
    const input = container.querySelector<HTMLInputElement>('[aria-label="Search notes"]')!;
    const tag = container.querySelectorAll<HTMLButtonElement>('[aria-label="Filter by tag"] button')[1];
    await act(async () => tag.click());
    await search(input, "Groceries");
    expect(container.textContent).toContain("No notes found");
    const reset = [...container.querySelectorAll("button")].find((button) => button.textContent === "Show all notes")!;
    await act(async () => reset.click());
    expect(input.value).toBe("");
    expect(tag.getAttribute("aria-pressed")).toBe("false");
    expect(container.querySelectorAll("a")).toHaveLength(2);
  });

  it("finds tagged notes and canvases and opens a body match with Enter", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    Element.prototype.scrollIntoView ??= () => {};
    mocks.queries["canvases"] = [{ _id: "canvas-1", title: "Sketch", updatedAt: 0, tagIds: ["tag-1"] }];
    const selectNote = vi.fn();
    await render(
      <QuickSwitcher
        open
        onOpenChange={vi.fn()}
        onSelectNote={selectNote}
        onSelectCanvas={vi.fn()}
        preloadedNotes={{} as never}
        preloadedTags={"tags:listTags" as never}
        preloadedCanvases={"canvases" as never}
      />,
    );
    const input = document.querySelector<HTMLInputElement>('[role="combobox"]')!;
    await search(input, "travel");
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(2);
    expect(document.body.textContent).toContain("Sketch");
    expect(document.body.textContent).toContain("Plans");
    await search(input, "groceries");
    expect(document.querySelector("mark")?.textContent).toBe("Groceries");
    await search(input, "book");
    expect(document.querySelector("mark")?.textContent).toBe("book");
    await press("Enter", { code: "Enter" });
    expect(selectNote).toHaveBeenCalledExactlyOnceWith(NOTE_ID);
  });
});

describe("notes list shortcuts", () => {
  it("focuses the notes search with / without typing it", async () => {
    await renderSidebar();
    const event = await press("/", { code: "Slash" });
    const search = container.querySelector('input[aria-label="Search notes"]');
    expect(document.activeElement).toBe(search);
    expect(event.defaultPrevented).toBe(true);
  });

  it("leaves / to the canvas on canvas pages", async () => {
    mocks.pathname = "/canvas/canvas-1";
    await renderSidebar();
    await press("/", { code: "Slash" });
    expect(document.activeElement).toBe(document.body);
  });

  it("switches between list and grid", async () => {
    const onViewModeChange = vi.fn();
    await renderSidebar({ onViewModeChange });
    await press("◊", altShift("KeyV"));
    expect(onViewModeChange).toHaveBeenCalledExactlyOnceWith("grid");
  });

  it("moves between the listed notes, wrapping at the ends", async () => {
    mocks.queries["tags:listTags"] = [{ _id: "tag-1", name: "Travel", color: "bg-blue-500" }];
    mocks.notes = [
      { _id: "note-1", title: "Lisbon", searchText: "", updatedAt: 4, tagIds: ["tag-1"] },
      { _id: "note-2", title: "Groceries", searchText: "", updatedAt: 3 },
      { _id: "note-3", title: "Porto", searchText: "", updatedAt: 2, tagIds: ["tag-1"] },
      { _id: "note-4", title: "Faro", searchText: "", updatedAt: 1, tagIds: ["tag-1"] },
    ];
    const onSelectNote = vi.fn();
    const next = () => press("ArrowDown", altShift("ArrowDown"));
    const previous = () => press("ArrowUp", altShift("ArrowUp"));
    await renderSidebar({ onSelectNote, selectedNoteId: NOTE_ID });
    await next();
    expect(onSelectNote).toHaveBeenLastCalledWith("note-2");
    await previous();
    expect(onSelectNote).toHaveBeenLastCalledWith("note-4");

    const tag = container.querySelectorAll<HTMLButtonElement>('[aria-label="Filter by tag"] button')[1];
    await act(async () => tag.click());
    await next();
    expect(onSelectNote).toHaveBeenLastCalledWith("note-3");

    // The open note is not one of the filtered notes.
    await renderSidebar({ onSelectNote, selectedNoteId: "note-2" as Id<"notes"> });
    await next();
    expect(onSelectNote).toHaveBeenLastCalledWith("note-1");
    await previous();
    expect(onSelectNote).toHaveBeenLastCalledWith("note-4");

    onSelectNote.mockClear();
    const typing = container.querySelector<HTMLTextAreaElement>('[data-testid="typing"]')!;
    typing.focus();
    await press("ArrowDown", altShift("ArrowDown"), typing);
    expect(onSelectNote).not.toHaveBeenCalled();
  });

  it("moves the selected note to trash, but not while typing", async () => {
    mocks.notes = [{ _id: NOTE_ID, title: "Plans", searchText: "", updatedAt: 0 }];
    await renderSidebar({ selectedNoteId: NOTE_ID });
    const typing = container.querySelector<HTMLTextAreaElement>('[data-testid="typing"]')!;
    typing.focus();
    await press("Backspace", altShift("Backspace"), typing);
    expect(mocks.mutate).not.toHaveBeenCalled();

    typing.blur();
    await press("Backspace", altShift("Backspace"));
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith("notes:softDeleteNote", { id: NOTE_ID });
  });

  it("has nothing to trash without a selected note", async () => {
    await renderSidebar();
    await press("Backspace", altShift("Backspace"));
    expect(mocks.mutate).not.toHaveBeenCalled();
  });
});

describe("note editor shortcuts", () => {
  it("opens version history while typing, owns the keyboard, and closes with the same keys or Escape", async () => {
    const { element } = await renderEditor();
    await act(async () => element.focus());
    await press("Ó", altShift("KeyH"), element);
    expect(versionHistory()).not.toBeNull();
    // Focus moves into the dialog.
    expect(versionHistory()!.contains(document.activeElement)).toBe(true);

    // Page shortcuts are suspended behind it.
    await press("g", { code: "KeyG" });
    await press("n", { code: "KeyN" });
    expect(mocks.push).not.toHaveBeenCalled();
    await press("˜", altShift("KeyN"));
    expect(mocks.mutate).not.toHaveBeenCalledWith("notes:createNote", expect.anything());

    await press("Ó", altShift("KeyH"));
    expect(versionHistory()).toBeNull();
    // Focus goes back to the note.
    expect(document.activeElement).toBe(element);

    await press("Ó", altShift("KeyH"), element);
    expect(versionHistory()).not.toBeNull();
    await press("Escape", { code: "Escape" });
    expect(versionHistory()).toBeNull();

    // Page shortcuts work again once it's closed.
    await act(async () => element.blur());
    await press("g", { code: "KeyG" });
    await press("n", { code: "KeyN" });
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/notes");
  });

  it("opens and closes the note's tags", async () => {
    await renderEditor();
    await press("Â", altShift("KeyM"));
    expect(document.querySelector('[data-slot="popover-content"]')?.textContent).toContain("No tags yet");
    await press("Â", altShift("KeyM"));
    expect(document.querySelector('[data-slot="popover-content"]')).toBeNull();
  });

  it("switches between the title and the text", async () => {
    const { element } = await renderEditor();
    const title = container.querySelector<HTMLTextAreaElement>('textarea[aria-label="Note title"]')!;
    await act(async () => element.focus());
    await press("Enter", altShift("Enter"), element);
    expect(document.activeElement).toBe(title);
    expect(title.selectionStart).toBe(title.value.length);

    await press("Enter", altShift("Enter"), title);
    await nextFrame();
    expect(document.activeElement).toBe(element);
    // The shortcut didn't type a line break into the title.
    expect(title.value).toBe("Plans");
  });

  it("creates a task from the selected text, or from the caret's line", async () => {
    const { element, editor } = await renderEditor();
    await act(async () => element.focus());
    await act(async () => {
      editor.commands.setTextSelection({ from: 10, to: 17 });
    });
    await press("\uF8FF", altShift("KeyK"), element);
    expect(document.querySelector('[data-testid="task-dialog"]')?.textContent).toBe("plumber");
  });

  it("creates a task from the caret's line when nothing is selected", async () => {
    const { element, editor } = await renderEditor();
    await act(async () => element.focus());
    await act(async () => {
      editor.commands.setTextSelection(22);
    });
    await press("\uF8FF", altShift("KeyK"), element);
    expect(document.querySelector('[data-testid="task-dialog"]')?.textContent).toBe("Buy paint");
  });

  it("only creates a task while typing in the note", async () => {
    await renderEditor();
    await press("\uF8FF", altShift("KeyK"));
    expect(document.querySelector('[data-testid="task-dialog"]')).toBeNull();
  });
});

describe("slash command menu", () => {
  async function openMenu() {
    await render(<RichTextEditor content="" onChange={vi.fn()} />);
    const element = container.querySelector<HTMLElement & { editor?: Editor }>(".tiptap")!;
    const editor = element.editor!;
    await act(async () => element.focus());
    await act(async () => {
      editor.commands.insertContent("/");
    });
    // Records key presses that reach the editor itself.
    const reachedEditor = vi.fn();
    element.addEventListener("keydown", (event) => reachedEditor(event.key));
    return { element, editor, reachedEditor };
  }

  function highlighted() {
    return document.querySelector("button.bg-accent")?.textContent;
  }

  it("moves with the arrow keys and runs the command with Enter, before the editor sees them", async () => {
    const { element, editor, reachedEditor } = await openMenu();
    expect(highlighted()).toContain("Heading 1");

    await press("ArrowDown", { code: "ArrowDown" }, element);
    expect(highlighted()).toContain("Heading 2");
    await press("ArrowDown", { code: "ArrowDown" }, element);
    await press("ArrowUp", { code: "ArrowUp" }, element);
    expect(highlighted()).toContain("Heading 2");

    await press("Enter", { code: "Enter" }, element);
    // Enter picked the command instead of starting a new line. The empty paragraph after it
    // is the one TipTap keeps at the end of every note.
    expect(editor.getHTML()).toBe("<h2></h2><p></p>");
    expect(highlighted()).toBeUndefined();
    expect(reachedEditor).not.toHaveBeenCalled();

    // With the menu closed, the editor gets its keys back.
    await press("Enter", { code: "Enter" }, element);
    expect(reachedEditor).toHaveBeenCalledWith("Enter");
  });

  it("closes with Escape without passing it on", async () => {
    const { element, reachedEditor } = await openMenu();
    await press("Escape", { code: "Escape" }, element);
    expect(highlighted()).toBeUndefined();
    expect(reachedEditor).not.toHaveBeenCalled();
  });

  it("lets Enter through when no command matches", async () => {
    const { element, editor, reachedEditor } = await openMenu();
    await act(async () => {
      editor.commands.insertContent("zzz");
    });
    expect(highlighted()).toBeUndefined();
    await press("Enter", { code: "Enter" }, element);
    expect(reachedEditor).toHaveBeenCalledWith("Enter");
  });
});

describe("dialogs own the keyboard", () => {
  it("suspends page shortcuts while the create dialog is open", async () => {
    await render(
      <>
        <GlobalHotkeys isAdmin={false} onOpenShortcuts={vi.fn()} />
        <CreateWorkspaceDialog kind="canvas" onCreate={vi.fn()}>
          <Button>New canvas</Button>
        </CreateWorkspaceDialog>
      </>,
    );
    await act(async () => container.querySelector("button")!.click());
    const dialog = document.querySelector('[role="dialog"]')!;
    const cancel = [...dialog.querySelectorAll("button")].find((button) => button.textContent === "Cancel")!;
    cancel.focus();
    await press("g", { code: "KeyG" });
    await press("n", { code: "KeyN" });
    expect(mocks.push).not.toHaveBeenCalled();

    await act(async () => cancel.click());
    await press("g", { code: "KeyG" });
    await press("n", { code: "KeyN" });
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/notes");
  });
});

describe("recently deleted shortcuts", () => {
  it("focuses the search with /", async () => {
    mocks.queries["notes:listTrash"] = [{ _id: "note-9", title: "Old", deletedAt: Date.now() }];
    await act(async () =>
      root.render(
        <KeyboardShortcutsProvider platform="mac">
          <WorkspaceTrash />
        </KeyboardShortcutsProvider>,
      ),
    );
    await press("/", { code: "Slash" });
    expect(document.activeElement).toBe(container.querySelector('input[aria-label="Search deleted notes"]'));
  });
});
