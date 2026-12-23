// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { getFunctionName } from "convex/server";
import { HotkeyManager, HotkeysProvider } from "@tanstack/react-hotkeys";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KanbanPageClient } from "@/app/(dashboard)/kanban/KanbanPageClient";
import { GlobalHotkeys } from "@/components/GlobalHotkeys";
import { KanbanBoard } from "@/components/kanban/KanbanBoard";
import type { Doc } from "@/convex/_generated/dataModel";
import { CUSTOM_HOTKEYS_STORAGE_KEY, KeyboardShortcutsProvider } from "@/providers/hotkeys-provider";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  mutate: vi.fn(),
  navigate: vi.fn(),
  openShortcuts: vi.fn(),
  authenticated: false,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/kanban",
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: mocks.push, back: vi.fn(), forward: vi.fn() }),
}));
// A plain link that honours onNavigate, so tests can see where it would go.
vi.mock("next/link", () => ({
  default: function Link({
    href,
    onNavigate,
    children,
    ...props
  }: {
    href: string;
    onNavigate?: (event: { preventDefault: () => void }) => void;
    children: ReactNode;
  }) {
    return (
      <a
        href={href}
        {...props}
        onClick={(event) => {
          event.preventDefault();
          let prevented = false;
          onNavigate?.({
            preventDefault: () => {
              prevented = true;
            },
          });
          if (!prevented) mocks.navigate(href);
        }}
      >
        {children}
      </a>
    );
  },
}));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }));
vi.mock("convex/react", () => ({
  useQuery: (reference: Parameters<typeof getFunctionName>[0], args: unknown) =>
    args !== "skip" && getFunctionName(reference) === "notes:getActiveNoteTitle" ? "Launch plan" : undefined,
  useMutation: (reference: Parameters<typeof getFunctionName>[0]) => {
    const mutation = (args: unknown) => mocks.mutate(getFunctionName(reference), args);
    return Object.assign(mutation, { withOptimisticUpdate: () => mutation });
  },
  useConvexAuth: () => ({ isAuthenticated: mocks.authenticated }),
}));
vi.mock("@convex-dev/better-auth/nextjs/client", () => ({
  usePreloadedAuthQuery: (preloaded: unknown) => (preloaded === "boards" ? BOARDS : []),
}));
vi.mock("@/components/ui/toast-notification", () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}));

function board(id: string, title: string) {
  return {
    _id: id,
    _creationTime: 0,
    title,
    userId: "user-1",
    createdAt: 0,
    updatedAt: 0,
    isDeleted: false,
    isPinned: false,
  } as unknown as Doc<"kanbanBoards">;
}
function column(id: string, title: string, order: number) {
  return { _id: id, _creationTime: 0, boardId: "board-1", title, order } as unknown as Doc<"kanbanColumns">;
}
function card(id: string, columnId: string, title: string, order: number, fields: object = {}) {
  return {
    _id: id,
    _creationTime: 0,
    boardId: "board-1",
    columnId,
    title,
    order,
    ...fields,
  } as unknown as Doc<"kanbanCards">;
}

const BOARDS = [board("board-1", "Launch"), board("board-2", "Hiring"), board("board-3", "Garden")];
const COLUMNS = [column("todo", "To do", 1000), column("doing", "Doing", 2000), column("done", "Done", 3000)];
const CARDS = [
  card("card-a", "todo", "Write brief", 1000, { sourceNoteId: "note-1" }),
  card("card-b", "todo", "Book venue", 2000),
  card("card-c", "doing", "Draft invites", 1000),
];

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.authenticated = false;
  mocks.mutate.mockReset().mockResolvedValue(undefined);
  // Node's global localStorage can shadow jsdom's browser storage.
  const { jsdom } = globalThis as typeof globalThis & { jsdom: { window: { localStorage: Storage } } };
  vi.stubGlobal("localStorage", jsdom.window.localStorage);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  window.history.replaceState(null, "", "/kanban?board=board-1");
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  localStorage.clear();
  vi.unstubAllGlobals();
  HotkeyManager.resetInstance();
});

async function render(children: ReactNode) {
  await act(async () =>
    root.render(
      <KeyboardShortcutsProvider platform="mac">
        <GlobalHotkeys isAdmin={false} onOpenShortcuts={mocks.openShortcuts} />
        <HotkeysProvider scope="kanban">{children}</HotkeysProvider>
      </KeyboardShortcutsProvider>,
    ),
  );
}

async function renderBoard(cards = CARDS) {
  await render(
    <KanbanBoard
      board={BOARDS[0]}
      tags={[]}
      initialColumns={COLUMNS}
      initialCards={cards}
      onToggleSidebar={() => {}}
      sidebarOpen
    />,
  );
}

async function renderPage() {
  await render(
    <KanbanPageClient
      preloadedBoards={"boards" as never}
      preloadedTags={"tags" as never}
      initialBoardData={{ boardId: BOARDS[0]._id, columns: COLUMNS, cards: CARDS }}
    />,
  );
}

async function press(
  key: string,
  init: KeyboardEventInit = {},
  target: Element = document.activeElement ?? document.body,
) {
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
    target.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true, cancelable: true, ...init }));
  });
}

async function type(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function taskButton(title: string) {
  const button = document.querySelector<HTMLButtonElement>(`button[aria-label="Open task: ${title}"]`);
  if (!button) throw new Error(`Missing task: ${title}`);
  return button;
}

function addTaskButton(columnId: string) {
  return document.querySelector<HTMLElement>(`[data-kanban-column="${columnId}"] [data-kanban-add-task]`);
}

function dialogs() {
  return [...document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"]')];
}

function button(label: string, parent: ParentNode = document) {
  const found = [...parent.querySelectorAll("button")].find((item) => item.textContent?.trim() === label);
  if (!found) throw new Error(`Missing button: ${label}`);
  return found;
}

async function focus(element: HTMLElement) {
  await act(async () => element.focus());
}

describe("board shortcuts", () => {
  it("adds a task with N to the focused column, or the first column", async () => {
    await renderBoard();
    await press("n", { code: "KeyN" });
    expect(dialogs()).toHaveLength(1);
    expect(dialogs()[0].textContent).toContain("Add task");
    expect(document.querySelector('[aria-label="Move task to column: To do"]')).not.toBeNull();
    await act(async () => button("Cancel", dialogs()[0]).click());
    expect(dialogs()).toHaveLength(0);

    await focus(taskButton("Draft invites"));
    await press("n", { code: "KeyN" });
    expect(document.querySelector('[aria-label="Move task to column: Doing"]')).not.toBeNull();
  });

  it("focuses task search with / and opens the new column form with C", async () => {
    await renderBoard();
    await press("/", { code: "Slash" });
    expect(document.activeElement?.getAttribute("aria-label")).toBe("Search tasks");

    await act(async () => (document.activeElement as HTMLElement).blur());
    await press("c", { code: "KeyC" });
    expect(document.activeElement?.getAttribute("aria-label")).toBe("New column title");
  });

  it("ignores single-key shortcuts while typing in a title field", async () => {
    await renderBoard();
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Rename board"]')!.click());
    const title = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Board title"]')!;
    expect(document.activeElement).toBe(title);

    for (const [key, code] of [
      ["n", "KeyN"],
      ["c", "KeyC"],
      ["/", "Slash"],
      ["ArrowDown", "ArrowDown"],
    ]) {
      await press(key, { code }, title);
    }
    expect(dialogs()).toHaveLength(0);
    expect(document.querySelector('[aria-label="New column title"]')).toBeNull();
    expect(document.activeElement).toBe(title);
  });

  it("moves focus between tasks and columns with the arrow keys", async () => {
    await renderBoard();
    await focus(taskButton("Write brief"));
    await press("ArrowDown", { code: "ArrowDown" });
    expect(document.activeElement).toBe(taskButton("Book venue"));
    await press("ArrowDown", { code: "ArrowDown" });
    expect(document.activeElement).toBe(addTaskButton("todo"));
    await press("ArrowUp", { code: "ArrowUp" });
    expect(document.activeElement).toBe(taskButton("Book venue"));

    // The next column has one task, so focus lands on it.
    await press("ArrowRight", { code: "ArrowRight" });
    expect(document.activeElement).toBe(taskButton("Draft invites"));
    // An empty column offers its Add task button.
    await press("ArrowRight", { code: "ArrowRight" });
    expect(document.activeElement).toBe(addTaskButton("done"));
    await press("ArrowLeft", { code: "ArrowLeft" });
    expect(document.activeElement).toBe(addTaskButton("doing"));

    // Outside the columns, arrow keys keep their usual meaning.
    const rename = document.querySelector<HTMLButtonElement>('[aria-label="Rename board"]')!;
    await focus(rename);
    await press("ArrowDown", { code: "ArrowDown" });
    expect(document.activeElement).toBe(rename);
  });

  it("moves the focused task to the next column with Shift+ArrowRight and keeps it focused", async () => {
    await renderBoard();
    await focus(taskButton("Write brief"));
    await press("ArrowRight", { code: "ArrowRight", shiftKey: true });
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith("kanban:moveCard", {
      id: "card-a",
      columnId: "doing",
      order: 2000,
    });

    // The board re-renders with the task in its new column.
    await renderBoard(
      CARDS.map((item) =>
        item._id === "card-a" ? ({ ...item, columnId: "doing", order: 2000 } as typeof item) : item,
      ),
    );
    expect(document.activeElement).toBe(taskButton("Write brief"));
    expect(document.activeElement?.closest("[data-kanban-column]")?.getAttribute("data-kanban-column")).toBe("doing");

    // The first column has nothing to its left.
    await focus(taskButton("Book venue"));
    await press("ArrowLeft", { code: "ArrowLeft", shiftKey: true });
    expect(mocks.mutate).toHaveBeenCalledOnce();
  });
});

describe("task dialog shortcuts", () => {
  it("owns the keyboard while open, so board and global shortcuts wait", async () => {
    await renderBoard();
    await act(async () => taskButton("Book venue").click());
    expect(dialogs()).toHaveLength(1);
    await focus(button("Cancel", dialogs()[0]));

    await press("n", { code: "KeyN" });
    await press("c", { code: "KeyC" });
    await press("?", { code: "Slash", shiftKey: true });
    await press("g", { code: "KeyG" });
    await press("n", { code: "KeyN" });
    expect(dialogs()).toHaveLength(1);
    expect(mocks.openShortcuts).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();

    await act(async () => button("Cancel", dialogs()[0]).click());
    await press("g", { code: "KeyG" });
    await press("n", { code: "KeyN" });
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/notes");
  });

  it("saves with Mod+Enter while typing in the description", async () => {
    await renderBoard();
    await act(async () => taskButton("Book venue").click());
    const description = dialogs()[0].querySelector<HTMLTextAreaElement>('textarea[placeholder^="Add context"]')!;
    await type(description, "Call two places");
    await focus(description);
    await press("Enter", { code: "Enter", metaKey: true }, description);
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
      "kanban:updateCard",
      expect.objectContaining({ id: "card-b", title: "Book venue", description: "Call two places" }),
    );
  });

  it("keeps working while typing after it's rebound", async () => {
    localStorage.setItem(CUSTOM_HOTKEYS_STORAGE_KEY, JSON.stringify({ "task.save": "Alt+Shift+S" }));
    await renderBoard();
    await act(async () => taskButton("Book venue").click());
    const description = dialogs()[0].querySelector<HTMLTextAreaElement>('textarea[placeholder^="Add context"]')!;
    await type(description, "Call two places");
    await focus(description);
    // macOS reports the Option character, as a real key press would.
    await press("Í", { code: "KeyS", altKey: true, shiftKey: true }, description);
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
      "kanban:updateCard",
      expect.objectContaining({ id: "card-b", description: "Call two places" }),
    );
  });

  it("opens the linked note with Alt+Shift+O, asking first about unsaved edits", async () => {
    mocks.authenticated = true;
    await renderBoard();
    await act(async () => taskButton("Write brief").click());
    const title = dialogs()[0].querySelector<HTMLTextAreaElement>("textarea")!;
    expect(document.activeElement).toBe(title);
    // macOS reports the character Option+Shift+O types.
    await press("Ø", { code: "KeyO", altKey: true, shiftKey: true }, title);
    expect(mocks.navigate).toHaveBeenCalledExactlyOnceWith("/notes/note-1");

    await type(title, "Write the brief");
    await press("Ø", { code: "KeyO", altKey: true, shiftKey: true }, title);
    expect(mocks.navigate).toHaveBeenCalledOnce();
    const discard = document.querySelector('[role="alertdialog"]');
    expect(discard?.textContent).toContain("Discard unsaved changes?");

    // The confirmation owns the keyboard in turn, so the task dialog can't save behind it.
    await press("Enter", { code: "Enter", metaKey: true });
    expect(mocks.mutate).not.toHaveBeenCalled();
  });

  it("suspends board shortcuts while the move dialog is open", async () => {
    await renderBoard();
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Move Write brief"]')!.click());
    expect(dialogs()[0].textContent).toContain("Move task");
    await focus(button("Doing", dialogs()[0]));
    await press("n", { code: "KeyN" });
    expect(dialogs()).toHaveLength(1);
  });
});

describe("board page shortcuts", () => {
  it("switches boards with Alt+Shift+ArrowDown and Alt+Shift+ArrowUp, wrapping around", async () => {
    await renderPage();
    await press("ArrowDown", { code: "ArrowDown", altKey: true, shiftKey: true });
    expect(window.location.search).toBe("?board=board-2");

    await renderPage();
    await press("ArrowUp", { code: "ArrowUp", altKey: true, shiftKey: true });
    await renderPage();
    await press("ArrowUp", { code: "ArrowUp", altKey: true, shiftKey: true });
    expect(window.location.search).toBe("?board=board-3");
  });

  it("toggles the board list with Alt+Shift+B and opens New board with Alt+Shift+N", async () => {
    await renderPage();
    expect(container.textContent).toContain("Your boards");
    await press("ı", { code: "KeyB", altKey: true, shiftKey: true });
    expect(container.textContent).not.toContain("Your boards");

    // New board shows the list again, since its dialog lives there.
    await press("˜", { code: "KeyN", altKey: true, shiftKey: true });
    expect(container.textContent).toContain("Your boards");
    expect(dialogs()).toHaveLength(1);
    expect(dialogs()[0].textContent).toContain("Create board");

    // The dialog owns the keyboard, so board shortcuts wait.
    await focus(button("Cancel", dialogs()[0]));
    await press("n", { code: "KeyN" });
    expect(dialogs()).toHaveLength(1);
  });
});
