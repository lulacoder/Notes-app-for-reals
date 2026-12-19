// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { getFunctionName } from "convex/server";
import { HotkeyManager, HotkeysProvider } from "@tanstack/react-hotkeys";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import AdminPage from "@/app/(dashboard)/admin/page";
import type { AdminUser } from "@/lib/admin";
import { KeyboardShortcutsProvider } from "@/providers/hotkeys-provider";

const mocks = vi.hoisted(() => ({ mutate: vi.fn() }));

vi.mock("convex/react", () => ({
  useQuery: (reference: Parameters<typeof getFunctionName>[0], args: unknown) => {
    if (args === "skip") return undefined;
    const name = getFunctionName(reference);
    if (name === "auth:getCurrentUser") return { _id: "self", role: "admin", banned: false };
    if (name === "admin:listUsers") return USERS;
    return undefined;
  },
  useMutation: (reference: Parameters<typeof getFunctionName>[0]) => (args: unknown) =>
    mocks.mutate(getFunctionName(reference), args),
}));
vi.mock("@/components/ui/toast-notification", () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}));

function account(id: string, name: string, day: number): AdminUser {
  return {
    _id: id,
    id,
    name,
    email: `${id}@example.com`,
    role: "user",
    banned: false,
    banReason: null,
    banExpires: null,
    image: null,
    createdAt: Date.UTC(2026, 10, day),
  };
}

// Newest first: Maya, Hana, Alex.
const USERS = [account("hana", "Hana Ali", 16), account("maya", "Maya Chen", 18), account("alex", "Alex Morgan", 14)];

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let container: HTMLDivElement;

beforeEach(() => {
  vi.clearAllMocks();
  const { jsdom } = globalThis as typeof globalThis & { jsdom: { window: { localStorage: Storage } } };
  vi.stubGlobal("localStorage", jsdom.window.localStorage);
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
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

async function render() {
  await act(async () =>
    root.render(
      <KeyboardShortcutsProvider platform="mac">
        <HotkeysProvider scope="admin">
          <AdminPage />
        </HotkeysProvider>
      </KeyboardShortcutsProvider>,
    ),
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

function details() {
  return container.querySelector<HTMLElement>('[aria-label="Account details"]')!.textContent;
}

it("focuses the user search with /", async () => {
  await render();
  await press("/", { code: "Slash" });
  expect(document.activeElement?.getAttribute("aria-label")).toBe("Search users by name or email");
});

it("moves between accounts with Alt+Shift+ArrowDown and Alt+Shift+ArrowUp, wrapping around", async () => {
  await render();
  expect(details()).toContain("Maya Chen");
  await press("ArrowDown", { code: "ArrowDown", altKey: true, shiftKey: true });
  expect(details()).toContain("Hana Ali");
  expect(document.activeElement?.getAttribute("aria-label")).toBe("View account for Hana Ali");

  await press("ArrowUp", { code: "ArrowUp", altKey: true, shiftKey: true });
  await press("ArrowUp", { code: "ArrowUp", altKey: true, shiftKey: true });
  expect(details()).toContain("Alex Morgan");
});

it("opens Create user with Alt+Shift+N, and the dialog owns the keyboard", async () => {
  await render();
  await press("˜", { code: "KeyN", altKey: true, shiftKey: true });
  const dialog = document.querySelector('[role="dialog"]');
  expect(dialog?.textContent).toContain("Create");

  const cancel = [...dialog!.querySelectorAll("button")].find((item) => item.textContent?.trim() === "Cancel")!;
  await act(async () => cancel.focus());
  await press("/", { code: "Slash" });
  await press("ArrowDown", { code: "ArrowDown", altKey: true, shiftKey: true });
  expect(document.activeElement).toBe(cancel);
  expect(details()).toContain("Maya Chen");
});
