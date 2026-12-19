// @vitest-environment jsdom
import { act, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { HotkeyManager, useAppHotkeys, useCustomHotkeys } from "@tanstack/react-hotkeys";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KeyboardShortcutsSection } from "@/app/(dashboard)/account/KeyboardShortcutsSection";
import { GlobalHotkeys } from "@/components/GlobalHotkeys";
import { KeyboardShortcutsDialog, KeyboardShortcutsOpenerProvider } from "@/components/KeyboardShortcuts";
import { CUSTOM_HOTKEYS_STORAGE_KEY, KeyboardShortcutsProvider } from "@/providers/hotkeys-provider";

const mocks = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  usePathname: () => "/notes",
  useRouter: () => ({ push: mocks.push, back: vi.fn(), forward: vi.fn() }),
}));
vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.clearAllMocks();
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

async function press(key: string, init: KeyboardEventInit = {}) {
  const target = document.activeElement ?? document.body;
  await act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));
    target.dispatchEvent(new KeyboardEvent("keyup", { key, bubbles: true, cancelable: true, ...init }));
  });
}

async function click(element: HTMLElement) {
  await act(async () => element.click());
}

function dialog() {
  return document.querySelector<HTMLElement>('[role="dialog"]');
}

function row(name: string) {
  const rows = [...document.querySelectorAll<HTMLLIElement>('[role="dialog"] li')];
  const match = rows.find((item) => item.querySelector("p")?.textContent?.startsWith(name));
  if (!match) throw new Error(`No shortcut row named ${name}`);
  return match;
}

function button(label: string) {
  const match = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  if (!match) throw new Error(`No button labelled ${label}`);
  return match;
}

function savedBindings(): unknown {
  return JSON.parse(localStorage.getItem(CUSTOM_HOTKEYS_STORAGE_KEY) ?? "null");
}

/** The dashboard's global shortcuts plus the shortcuts dialog, opened in Customize mode. */
function Harness() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <GlobalHotkeys isAdmin={false} onOpenShortcuts={() => setOpen(true)} />
      <KeyboardShortcutsDialog open={open} onOpenChange={setOpen} isAdmin={false} customize />
    </>
  );
}

async function closeDialog() {
  await press("Escape", { code: "Escape" });
  expect(dialog()).toBeNull();
}

async function goToNotesWith(second: string) {
  await press("g", { code: "KeyG" });
  await press(second, { code: `Key${second.toUpperCase()}` });
}

describe("rebinding shortcuts", () => {
  it("records a new sequence, saves it, and only the new binding fires", async () => {
    await render(<Harness />);
    await click(button("Change Go to notes"));
    expect(row("Go to notes").dataset.recording).toBe("true");
    expect(document.activeElement).toBe(button("Cancel changing Go to notes"));

    await press("g", { code: "KeyG" });
    await press("h", { code: "KeyH" });
    await press("Enter", { code: "Enter" });

    const notes = row("Go to notes");
    expect(notes.dataset.recording).toBeUndefined();
    expect(notes.textContent).toContain("G then H");
    expect(notes.textContent).toContain("Customized");
    expect(notes.querySelector('[role="status"]')?.textContent).toBe("Go to notes is now G then H.");
    // Focus goes back to the Change button.
    expect(document.activeElement).toBe(button("Change Go to notes"));
    expect(savedBindings()).toEqual({ "nav.notes": ["G", "H"] });
    // Recording didn't run the shortcuts it was given.
    expect(mocks.push).not.toHaveBeenCalled();

    await closeDialog();
    await goToNotesWith("n");
    expect(mocks.push).not.toHaveBeenCalled();
    await goToNotesWith("h");
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/notes");
  });

  it("rejects a binding another shortcut uses, names it, and keeps recording", async () => {
    await render(<Harness />);
    await click(button("Change Go to notes"));
    await press("g", { code: "KeyG" });
    await press("c", { code: "KeyC" });
    await press("Enter", { code: "Enter" });

    const notes = row("Go to notes");
    expect(notes.dataset.recording).toBe("true");
    expect(notes.querySelector('[role="status"]')?.textContent).toBe("Used by Go to canvas. Try another shortcut.");
    expect(savedBindings()).toBeNull();

    // Pausing works for the dialog's own `?` too: it's recorded, not run, and matched to Shift+/.
    await press("?", { code: "Slash", shiftKey: true });
    await press("Enter", { code: "Enter" });
    expect(dialog()).not.toBeNull();
    expect(notes.querySelector('[role="status"]')?.textContent).toBe(
      "Used by Keyboard shortcuts. Try another shortcut.",
    );
  });

  it("cancels recording with Escape without closing the dialog", async () => {
    await render(<Harness />);
    await click(button("Change Go to notes"));
    await press("g", { code: "KeyG" });
    await press("Escape", { code: "Escape" });

    expect(dialog()).not.toBeNull();
    const notes = row("Go to notes");
    expect(notes.dataset.recording).toBeUndefined();
    expect(notes.textContent).toContain("G then N");
    expect(document.activeElement).toBe(button("Change Go to notes"));
    expect(savedBindings()).toBeNull();

    // With nothing recording, Escape closes the dialog as usual.
    await closeDialog();
  });

  it("removes a binding so the shortcut no longer fires", async () => {
    await render(<Harness />);
    await click(button("Remove Go to notes"));

    const notes = row("Go to notes");
    expect(notes.textContent).toContain("Not set");
    expect(notes.textContent).toContain("Customized");
    expect(document.activeElement).toBe(button("Change Go to notes"));
    expect(savedBindings()).toEqual({ "nav.notes": null });

    await closeDialog();
    await goToNotesWith("n");
    expect(mocks.push).not.toHaveBeenCalled();
  });

  it("resets one shortcut, or all of them, to the defaults", async () => {
    localStorage.setItem(CUSTOM_HOTKEYS_STORAGE_KEY, JSON.stringify({ "nav.notes": ["G", "H"], "nav.canvas": null }));
    await render(<Harness />);
    expect(row("Go to notes").textContent).toContain("G then H");

    await click(button("Reset Go to notes to default"));
    expect(row("Go to notes").textContent).toContain("G then N");
    expect(row("Go to notes").textContent).not.toContain("Customized");
    expect(document.activeElement).toBe(button("Change Go to notes"));
    expect(savedBindings()).toEqual({ "nav.canvas": null });

    const resetAll = [...dialog()!.querySelectorAll("button")].find(
      (item) => item.textContent === "Reset all shortcuts",
    )!;
    await click(resetAll);
    expect(row("Go to canvas").textContent).toContain("G then C");
    expect(savedBindings()).toEqual({});
    expect(resetAll.disabled).toBe(true);

    await closeDialog();
    await goToNotesWith("n");
    expect(mocks.push).toHaveBeenCalledExactlyOnceWith("/notes");
  });

  it("requires a modifier for shortcuts that work while typing", async () => {
    await render(<Harness />);
    await click(button("Change New note"));
    await press("j", { code: "KeyJ" });
    await press("Enter", { code: "Enter" });

    const newNote = row("New note");
    expect(newNote.dataset.recording).toBe("true");
    expect(newNote.querySelector('[role="status"]')?.textContent).toBe(
      "This shortcut also works while you type, so it needs Command, Option, or Control.",
    );
    // Shift alone isn't enough either.
    await press("J", { code: "KeyJ", shiftKey: true });
    await press("Enter", { code: "Enter" });
    expect(newNote.dataset.recording).toBe("true");
    expect(savedBindings()).toBeNull();

    await press("j", { code: "KeyJ", metaKey: true });
    await press("Enter", { code: "Enter" });
    expect(newNote.dataset.recording).toBeUndefined();
    expect(savedBindings()).toEqual({ "note.new": "Mod+J" });
  });
});

describe("shipped defaults", () => {
  it("never conflict with each other, so every shortcut can be reset", async () => {
    const conflicts: string[] = [];
    function Check() {
      const { findConflicts } = useCustomHotkeys();
      for (const { id, defaultHotkey } of Object.values(useAppHotkeys())) {
        if (!defaultHotkey) continue;
        for (const other of findConflicts(id, defaultHotkey)) conflicts.push(`${id} ↔ ${other.id}`);
      }
      return null;
    }
    await render(<Check />);
    expect(conflicts).toEqual([]);
  });
});

describe("account page", () => {
  it("opens the shortcuts dialog in Customize mode", async () => {
    function AccountHarness() {
      const [mode, setMode] = useState<"view" | "customize" | null>(null);
      return (
        <>
          <KeyboardShortcutsOpenerProvider open={(options) => setMode(options?.customize ? "customize" : "view")}>
            <KeyboardShortcutsSection />
          </KeyboardShortcutsOpenerProvider>
          <KeyboardShortcutsDialog
            open={mode !== null}
            onOpenChange={(open) => {
              if (!open) setMode(null);
            }}
            customize={mode === "customize"}
            isAdmin={false}
          />
        </>
      );
    }
    await render(<AccountHarness />);
    const open = [...container.querySelectorAll("button")].find((item) => item.textContent === "Customize shortcuts")!;
    await click(open);

    expect(dialog()).not.toBeNull();
    expect(dialog()!.querySelector('button[aria-pressed="true"]')?.textContent).toBe("Done");
    expect(button("Change Go to notes")).not.toBeNull();
  });
});
