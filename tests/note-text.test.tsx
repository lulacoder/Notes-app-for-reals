// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Preloaded } from "convex/react";
import { HotkeyManager } from "@tanstack/react-hotkeys";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { QuickSwitcher } from "@/components/QuickSwitcher";
import type { api } from "@/convex/_generated/api";
import type { PreloadedCanvases, PreloadedNotes } from "@/lib/notes-data";
import { scoreDocument } from "@/lib/quick-switcher-filter";
import { KeyboardShortcutsProvider } from "@/providers/hotkeys-provider";
import { NoteTextProvider } from "@/providers/note-text-provider";

interface TestNote {
  _id: string;
  title: string;
  preview: string;
  updatedAt: number;
}
type TextResult = { id: string; text: string }[];

const mocks = vi.hoisted(() => ({
  notes: [] as TestNote[],
  query: vi.fn<(reference: unknown, args: { ids: string[] }) => Promise<TextResult>>(),
}));
const convex = vi.hoisted(() => ({ query: (...args: [unknown, { ids: string[] }]) => mocks.query(...args) }));

vi.mock("convex/react", () => ({
  useConvex: () => convex,
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
}));
vi.mock("@convex-dev/better-auth/nextjs/client", () => ({
  usePreloadedAuthQuery: (query: string) => (query === "notes" ? mocks.notes : []),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let container: HTMLDivElement;
const preloadedNotes = "notes" as unknown as PreloadedNotes;

beforeEach(() => {
  mocks.query.mockReset();
  mocks.notes = [
    { _id: "a", title: "Trip", preview: "Pack bags", updatedAt: 1 },
    { _id: "b", title: "Groceries", preview: "Eggs", updatedAt: 1 },
  ];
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
  Element.prototype.scrollIntoView ??= () => {};
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
  HotkeyManager.resetInstance();
});

async function render() {
  await act(async () =>
    root.render(
      <KeyboardShortcutsProvider platform="mac">
        <NoteTextProvider preloadedNotes={preloadedNotes}>
          <QuickSwitcher
            open
            onOpenChange={() => {}}
            onSelectNote={() => {}}
            onSelectCanvas={() => {}}
            preloadedNotes={preloadedNotes}
            preloadedCanvases={"canvases" as unknown as PreloadedCanvases}
            preloadedTags={"tags" as unknown as Preloaded<typeof api.tags.listTags>}
          />
        </NoteTextProvider>
      </KeyboardShortcutsProvider>,
    ),
  );
}

async function search(value: string) {
  await act(async () => {
    const input = document.querySelector<HTMLInputElement>("[cmdk-input]")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function results() {
  return [...document.querySelectorAll('[cmdk-item][data-value^="note:"]')].map((item) =>
    item.getAttribute("data-value"),
  );
}

describe("note text for search", () => {
  it("finds a match in text that arrives after the search was typed", async () => {
    let respond: (texts: TextResult) => void = () => {};
    mocks.query.mockReturnValue(new Promise((resolve) => (respond = resolve)));
    await render();
    await search("lighthouse");
    expect(results()).toEqual([]);
    await act(async () =>
      respond([
        { id: "a", text: "Pack bags and visit the lighthouse" },
        { id: "b", text: "Eggs" },
      ]),
    );
    expect(results()).toEqual(["note:a"]);
    expect(document.querySelector("mark")?.textContent).toBe("lighthouse");
  });

  it("asks again only for the rest of a batch and for notes that changed", async () => {
    // Answers for one note at a time, like the server does with very long notes.
    mocks.query.mockImplementation(async (_, { ids }) => [{ id: ids[0], text: `Text of ${ids[0]}` }]);
    await render();
    expect(mocks.query.mock.calls.map(([, { ids }]) => ids)).toEqual([["a", "b"], ["b"]]);
    mocks.notes = [mocks.notes[0], { ...mocks.notes[1], updatedAt: 2 }];
    await render();
    expect(mocks.query.mock.calls.slice(2).map(([, { ids }]) => ids)).toEqual([["b"]]);
  });

  it("updates an open search when a note's text changes", async () => {
    mocks.query.mockResolvedValueOnce([
      { id: "a", text: "Pack bags" },
      { id: "b", text: "Eggs near the lighthouse" },
    ]);
    await render();
    await search("lighthouse");
    expect(results()).toEqual(["note:b"]);

    mocks.query.mockResolvedValueOnce([{ id: "a", text: "Visit the lighthouse" }]);
    mocks.notes = [{ ...mocks.notes[0], updatedAt: 2 }, mocks.notes[1]];
    await render();
    expect(results().sort()).toEqual(["note:a", "note:b"]);

    mocks.query.mockResolvedValueOnce([{ id: "b", text: "Eggs" }]);
    mocks.notes = [mocks.notes[0], { ...mocks.notes[1], updatedAt: 2 }];
    await render();
    expect(results()).toEqual(["note:a"]);
  });

  it("searches titles and previews when the text can't load, then tries again", async () => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.query.mockRejectedValueOnce(new Error("offline"));
    await render();
    await search("pack");
    expect(results()).toEqual(["note:a"]);
    expect(mocks.query).toHaveBeenCalledTimes(1);

    mocks.query.mockResolvedValueOnce([
      { id: "a", text: "Pack bags" },
      { id: "b", text: "Eggs to pack" },
    ]);
    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    expect(results().sort()).toEqual(["note:a", "note:b"]);
    expect(mocks.query).toHaveBeenCalledTimes(2);
  });
});

describe("quick switcher ranking", () => {
  const text = "book the hotel near the river";

  it("ranks titles over phrases over scattered words", () => {
    const title = scoreDocument("Hotel ideas", [], "", "hotel");
    const phrase = scoreDocument("Trip", [], text, "hotel near");
    const words = scoreDocument("Trip", [], text, "river hotel");
    expect(title).toBeGreaterThan(phrase);
    expect(phrase).toBeGreaterThan(words);
    expect(words).toBeGreaterThan(0);
  });

  it("matches words split between the title, tags, and text", () => {
    expect(scoreDocument("Lisbon", ["Travel"], text, "lisbon hotel")).toBeGreaterThan(0);
    expect(scoreDocument("Plans", ["Travel"], text, "travel river")).toBeGreaterThan(0);
  });

  it("keeps fuzzy titles, and hides notes that only contain the letters", () => {
    expect(scoreDocument("Groceries", [], "", "grcs")).toBeGreaterThan(0);
    expect(scoreDocument("Trip", [], text, "bkhtl")).toBe(0);
  });
});
