// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { HotkeyManager } from "@tanstack/react-hotkeys";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { CanvasEditor } from "@/components/CanvasEditor";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { sendNoteToCanvas } from "@/lib/canvas/pending-notes";
import type { PreloadedNotes } from "@/lib/notes-data";
import { KeyboardShortcutsProvider } from "@/providers/hotkeys-provider";
import { NoteTextProvider } from "@/providers/note-text-provider";

const FULL_TEXT = `Start ${"word ".repeat(60)}end`;

const mocks = vi.hoisted(() => ({
  notes: [{ _id: "trip", title: "Trip", preview: "Start word…", updatedAt: 1 }],
  convex: { query: vi.fn() },
  router: { push: vi.fn() },
  toast: { error: vi.fn() },
  embedNote: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => mocks.router }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light" }) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("convex/react", () => ({
  useConvex: () => mocks.convex,
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
}));
vi.mock("@convex-dev/better-auth/nextjs/client", () => ({ usePreloadedAuthQuery: () => mocks.notes }));
vi.mock("@/providers/notes-provider", () => ({ useNotesData: () => ({ preloadedNotes: "notes" }) }));
vi.mock("@/components/ui/toast-notification", () => ({ useToast: () => mocks.toast }));
vi.mock("@/lib/canvas/use-canvas-document", () => ({
  useCanvasDocument: () => ({ status: "saved", conflict: false, recovered: false, loadingSaved: false }),
}));
vi.mock("@/lib/canvas/engine", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/canvas/engine")>();
  class Engine extends actual.CanvasEngine {
    embedNote(note: { id: string; title: string; preview: string }) {
      mocks.embedNote(note);
    }
  }
  return { ...actual, CanvasEngine: Engine };
});

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  const { jsdom } = globalThis as typeof globalThis & { jsdom: { window: { localStorage: Storage } } };
  vi.stubGlobal("localStorage", jsdom.window.localStorage);
  root = createRoot(document.body.appendChild(document.createElement("div")));
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  HotkeyManager.resetInstance();
});

it("adds a sent note with its full text, even when the text fails to load at first", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.convex.query.mockRejectedValueOnce(new Error("offline"));
  sendNoteToCanvas("canvas", "trip");
  const canvas = { _id: "canvas", title: "Plan", content: "" } as unknown as Doc<"canvases">;
  await act(async () =>
    root.render(
      <KeyboardShortcutsProvider platform="mac">
        <NoteTextProvider preloadedNotes={"notes" as unknown as PreloadedNotes}>
          <CanvasEditor canvasId={"canvas" as Id<"canvases">} initialCanvas={canvas} />
        </NoteTextProvider>
      </KeyboardShortcutsProvider>,
    ),
  );
  expect(mocks.embedNote).not.toHaveBeenCalled();
  expect(mocks.toast.error).toHaveBeenCalledTimes(1);
  expect(mocks.toast.error).toHaveBeenCalledWith("Could not add note yet", expect.any(String));

  mocks.convex.query.mockResolvedValueOnce([{ id: "trip", text: FULL_TEXT }]);
  await act(async () => vi.advanceTimersByTimeAsync(30_000));
  expect(mocks.embedNote).toHaveBeenCalledTimes(1);
  expect(mocks.embedNote).toHaveBeenCalledWith({ id: "trip", title: "Trip", preview: FULL_TEXT });
  expect(mocks.toast.error).toHaveBeenCalledTimes(1);
});
