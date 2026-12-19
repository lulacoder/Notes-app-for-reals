// @vitest-environment jsdom
import { act, useRef, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { getFunctionName } from "convex/server";
import { HotkeyManager } from "@tanstack/react-hotkeys";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GlobalHotkeys } from "@/components/GlobalHotkeys";
import { KeyboardShortcutsDialog } from "@/components/KeyboardShortcuts";
import { QuickSwitcher } from "@/components/QuickSwitcher";
import { WorkspaceShell } from "@/components/WorkspaceShell";
import { CUSTOM_HOTKEYS_STORAGE_KEY, KeyboardShortcutsProvider } from "@/providers/hotkeys-provider";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  back: vi.fn(),
  mutate: vi.fn(),
  setTheme: vi.fn(),
  error: vi.fn(),
  isMobile: false,
  notes: [] as Array<{ _id: string; title: string }>,
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/notes",
  useRouter: () => ({ push: mocks.push, back: mocks.back, forward: vi.fn() }),
}));
vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light", setTheme: mocks.setTheme }),
}));
// Stands in for the lazily loaded quick switcher.
vi.mock("next/dynamic", () => ({
  default: () =>
    function QuickSwitcher({ open }: { open: boolean }) {
      return open ? <div data-testid="quick-switcher" /> : null;
    },
}));
vi.mock("convex/react", () => ({
  useMutation: (reference: Parameters<typeof getFunctionName>[0]) => (args: unknown) =>
    mocks.mutate(getFunctionName(reference), args),
  useQuery: () => undefined,
  useConvexAuth: () => ({ isAuthenticated: true }),
}));
vi.mock("@convex-dev/better-auth/nextjs/client", () => ({ usePreloadedAuthQuery: () => [] }));
vi.mock("@/providers/notes-provider", () => ({ useNotesData: () => ({}) }));
vi.mock("@/lib/use-notes-queries", () => ({ useNoteSummaries: () => mocks.notes }));
vi.mock("@/lib/use-notes-view-mode", () => ({ useNotesViewMode: () => ["list", vi.fn()] }));
vi.mock("@/components/ui/toast-notification", () => ({ useToast: () => ({ error: mocks.error }) }));
vi.mock("@/lib/offline-notes", () => ({ cacheCatalog: vi.fn() }));
vi.mock("@/lib/use-sidebar-drawer", () => ({
  useSidebarDrawer: () => ({ drawerRef: useRef(null), backdropRef: useRef(null), isMobile: mocks.isMobile }),
}));
vi.mock("@/components/Sidebar", () => ({ Sidebar: () => null }));
vi.mock("@/components/MobileNav", () => ({
  MobileNav: ({ onToggleSidebar }: { onToggleSidebar: () => void }) => (
    <button type="button" data-testid="toggle-sidebar" onClick={onToggleSidebar} />
  ),
}));
vi.mock("@/components/marketing/Brand", () => ({ Brand: () => null }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.isMobile = false;
  mocks.notes = [];
  mocks.mutate.mockReset().mockResolvedValue(undefined);
  // Node's global localStorage can shadow jsdom's browser storage.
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
  HotkeyManager.resetInstance();
});

async function render(children: ReactNode) {
  await act(async () => root.render(<KeyboardShortcutsProvider platform="mac">{children}</KeyboardShortcutsProvider>));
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

function CheatSheetHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <GlobalHotkeys isAdmin={false} onOpenShortcuts={() => setOpen(true)} />
      <KeyboardShortcutsDialog open={open} onOpenChange={setOpen} isAdmin={false} />
    </>
  );
}

describe("global shortcuts", () => {
  it("navigates with a G then N sequence", async () => {
    await render(<GlobalHotkeys isAdmin={false} onOpenShortcuts={() => {}} />);
    await press("g", { code: "KeyG" });
    await press("n", { code: "KeyN" });
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/notes");
  });

  it("only lets admins jump to the admin panel", async () => {
    await render(<GlobalHotkeys isAdmin={false} onOpenShortcuts={() => {}} />);
    await press("g", { code: "KeyG" });
    await press("d", { code: "KeyD" });
    expect(mocks.push).not.toHaveBeenCalled();

    await render(<GlobalHotkeys isAdmin onOpenShortcuts={() => {}} />);
    await press("g", { code: "KeyG" });
    await press("d", { code: "KeyD" });
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/admin");
  });

  it("toggles the theme and goes back", async () => {
    await render(<GlobalHotkeys isAdmin={false} onOpenShortcuts={() => {}} />);
    await press("¬", { code: "KeyL", altKey: true, shiftKey: true });
    expect(mocks.setTheme).toHaveBeenCalledExactlyOnceWith("dark");
    await press("ArrowLeft", { code: "ArrowLeft", altKey: true, shiftKey: true });
    expect(mocks.back).toHaveBeenCalledOnce();
  });

  it("applies a custom binding saved in localStorage instead of the default", async () => {
    localStorage.setItem(CUSTOM_HOTKEYS_STORAGE_KEY, JSON.stringify({ "nav.notes": ["G", "H"] }));
    await render(<GlobalHotkeys isAdmin={false} onOpenShortcuts={() => {}} />);
    await press("g", { code: "KeyG" });
    await press("n", { code: "KeyN" });
    expect(mocks.push).not.toHaveBeenCalled();
    await press("g", { code: "KeyG" });
    await press("h", { code: "KeyH" });
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/notes");
  });

  it("ignores malformed saved bindings", async () => {
    localStorage.setItem(CUSTOM_HOTKEYS_STORAGE_KEY, "{not json");
    await render(<GlobalHotkeys isAdmin={false} onOpenShortcuts={() => {}} />);
    await press("g", { code: "KeyG" });
    await press("n", { code: "KeyN" });
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/notes");
  });
});

describe("keyboard shortcuts dialog", () => {
  it("opens with ?, lists shortcuts by group, owns the keyboard, and closes with ?", async () => {
    await render(<CheatSheetHarness />);
    await press("?", { code: "Slash", shiftKey: true });

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain("Keyboard shortcuts");
    const groups = [...dialog!.querySelectorAll("h3")].map((heading) => heading.textContent);
    expect(groups).toEqual(["Navigation", "General", "Notes", "Editor", "Canvas", "Boards"]);
    const navigation = dialog!.querySelector(`ul[aria-labelledby="${dialog!.querySelector("h3")!.id}"]`)!;
    expect(navigation.textContent).toContain("Go to notes");
    expect(navigation.textContent).toContain("G then N");
    expect(navigation.textContent).toContain("⌘K");
    // Alternate keys for one action share a row, such as + / = / ⌘= for Zoom in.
    const zoomIn = [...dialog!.querySelectorAll("li")].filter((row) => row.textContent?.startsWith("Zoom in"));
    expect(zoomIn).toHaveLength(1);
    expect(zoomIn[0].textContent).toContain("or");
    // Admin-only shortcuts stay hidden from other users.
    expect(dialog!.textContent).not.toContain("Go to admin panel");
    // Notes shortcuts aren't registered on this page, so they're marked rather than hidden.
    const newNote = [...dialog!.querySelectorAll("li")].find((row) => row.textContent?.includes("New note"))!;
    expect(newNote.dataset.status).toBe("inactive");
    expect(newNote.textContent).toContain("not available on this page");

    // Page shortcuts are suspended while the dialog is open.
    await press("g", { code: "KeyG" });
    await press("n", { code: "KeyN" });
    expect(mocks.push).not.toHaveBeenCalled();

    await press("?", { code: "Slash", shiftKey: true });
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    await press("g", { code: "KeyG" });
    await press("n", { code: "KeyN" });
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/notes");
  });
});

describe("quick switcher", () => {
  it("owns the keyboard while open, and Mod+K closes it", async () => {
    // jsdom lacks the observers the command list uses.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    Element.prototype.scrollIntoView ??= () => {};
    const onOpenChange = vi.fn();
    await render(
      <>
        <GlobalHotkeys isAdmin={false} onOpenShortcuts={() => {}} />
        <QuickSwitcher
          open
          onOpenChange={onOpenChange}
          onSelectNote={vi.fn()}
          onSelectCanvas={vi.fn()}
          preloadedNotes={{} as never}
          preloadedCanvases={{} as never}
          preloadedTags={{} as never}
        />
      </>,
    );
    const close = document.querySelector<HTMLElement>('[role="dialog"] [data-slot="dialog-close"]')!;
    await act(async () => close.focus());
    await press("g", { code: "KeyG" });
    await press("n", { code: "KeyN" });
    expect(mocks.push).not.toHaveBeenCalled();

    await press("k", { code: "KeyK", metaKey: true });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe("workspace shortcuts", () => {
  it("toggles the quick switcher with Mod+K", async () => {
    await render(
      <WorkspaceShell owner="user-1">
        <textarea />
      </WorkspaceShell>,
    );
    await press("k", { code: "KeyK", metaKey: true });
    expect(document.querySelector('[data-testid="quick-switcher"]')).not.toBeNull();
    await press("k", { code: "KeyK", metaKey: true });
    expect(document.querySelector('[data-testid="quick-switcher"]')).toBeNull();
  });

  it("creates a note with Alt+Shift+N even while typing", async () => {
    mocks.mutate.mockResolvedValueOnce("note-2");
    await render(
      <WorkspaceShell owner="user-1">
        <textarea />
      </WorkspaceShell>,
    );
    const textarea = container.querySelector("textarea")!;
    textarea.focus();
    // macOS reports the character Option+Shift+N types.
    await press("˜", { code: "KeyN", altKey: true, shiftKey: true }, textarea);
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith("notes:createNote", {});
    expect(mocks.push).toHaveBeenCalledWith("/notes/note-2", { scroll: false });
  });

  it("creates one note when the shortcut repeats before it opens", async () => {
    let finish!: (id: string) => void;
    mocks.mutate.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await render(
      <WorkspaceShell owner="user-1">
        <textarea />
      </WorkspaceShell>,
    );
    const newNote = () => press("˜", { code: "KeyN", altKey: true, shiftKey: true });
    await newNote();
    await newNote();
    expect(mocks.mutate).toHaveBeenCalledOnce();
    await act(async () => finish("note-2"));
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/notes/note-2", { scroll: false });

    mocks.mutate.mockResolvedValueOnce("note-3");
    await newNote();
    expect(mocks.push).toHaveBeenLastCalledWith("/notes/note-3", { scroll: false });
  });

  it("reports a note that could not be created and allows another try", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.mutate.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce("note-2");
    await render(
      <WorkspaceShell owner="user-1">
        <textarea />
      </WorkspaceShell>,
    );
    await press("˜", { code: "KeyN", altKey: true, shiftKey: true });
    expect(mocks.error).toHaveBeenCalledExactlyOnceWith("Could not create note", "Please try again.");
    expect(mocks.push).not.toHaveBeenCalled();
    await press("˜", { code: "KeyN", altKey: true, shiftKey: true });
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/notes/note-2", { scroll: false });
    consoleError.mockRestore();
  });

  it("pins notes outside text fields only", async () => {
    mocks.notes = [
      { _id: "note-1", title: "A" },
      { _id: "note-2", title: "B" },
    ];
    await render(
      <WorkspaceShell owner="user-1">
        <textarea />
      </WorkspaceShell>,
    );
    const textarea = container.querySelector("textarea")!;
    textarea.focus();
    await press("∏", { code: "KeyP", altKey: true, shiftKey: true }, textarea);
    expect(mocks.mutate).not.toHaveBeenCalled();

    textarea.blur();
    await press("∏", { code: "KeyP", altKey: true, shiftKey: true });
    expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith("notes:togglePin", { id: "note-1" });
  });

  it("closes the mobile drawer with Escape unless a menu inside it handled the key", async () => {
    mocks.isMobile = true;
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    await render(
      <WorkspaceShell owner="user-1">
        <textarea />
      </WorkspaceShell>,
    );
    const drawer = container.querySelector<HTMLElement>("[data-mobile-sidebar]")!;
    await act(async () => container.querySelector<HTMLButtonElement>('[data-testid="toggle-sidebar"]')!.click());
    expect(drawer.getAttribute("role")).toBe("dialog");
    expect(document.activeElement).toBe(drawer);

    // A Radix menu closes on Escape from a capture listener and prevents it.
    function menuEscape(event: KeyboardEvent) {
      event.preventDefault();
    }
    document.addEventListener("keydown", menuEscape, { capture: true });
    await press("Escape", { code: "Escape" });
    document.removeEventListener("keydown", menuEscape, { capture: true });
    expect(drawer.getAttribute("role")).toBe("dialog");

    await press("Escape", { code: "Escape" });
    expect(drawer.getAttribute("role")).toBeNull();
  });
});
