// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

import type { Editor } from "@tiptap/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NoteEditor } from "@/components/NoteEditor";
import { VersionHistory } from "@/components/VersionHistory";
import { RichTextEditor } from "@/components/editor";
import { linkHref } from "@/components/editor/LinkPopover";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { extractTitleFromHtml } from "@/lib/html-utils";
import { KeyboardShortcutsProvider } from "@/providers/hotkeys-provider";

const mocks = vi.hoisted(() => ({ queries: {} as Record<string, unknown> }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("convex/react", () => ({
  useQuery: (reference: FunctionReference<"query">, args: unknown) =>
    args === "skip" ? undefined : mocks.queries[getFunctionName(reference)],
  useMutation: () => vi.fn(),
  useConvexAuth: () => ({ isAuthenticated: true, isLoading: false }),
  useConvexConnectionState: () => ({ isWebSocketConnected: true }),
}));
vi.mock("@/lib/use-image-upload", () => ({ useImageUpload: () => ({ uploadImage: vi.fn() }) }));
vi.mock("@/components/ui/toast-notification", () => ({
  useToast: () => ({ toast: vi.fn(), error: vi.fn(), success: vi.fn() }),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let container: HTMLDivElement;

const NOTE_ID = "note-1" as Id<"notes">;
const NOTE = {
  _id: NOTE_ID,
  _creationTime: 0,
  title: "Untitled",
  content: "",
  userId: "user-1",
  createdAt: 0,
  updatedAt: 0,
  isDeleted: false,
  tagIds: [],
} as Doc<"notes">;

beforeEach(() => {
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  mocks.queries = {};
});

async function render(node: ReactNode) {
  await act(async () => root.render(<KeyboardShortcutsProvider platform="mac">{node}</KeyboardShortcutsProvider>));
}

function currentEditor() {
  const element = document.querySelector<HTMLElement & { editor?: Editor }>(".tiptap");
  if (!element?.editor) throw new Error("Missing rich text editor");
  return element.editor;
}

describe("note title", () => {
  async function openNote(note: Doc<"notes">) {
    mocks.queries = { "notes:getNote": note, "tags:listTags": [] };
    await render(<NoteEditor noteId={NOTE_ID} initialNote={note} />);
    const field = container.querySelector<HTMLTextAreaElement>('[aria-label="Note title"]')!;
    async function type(text: string) {
      for (const letter of text)
        await act(async () => {
          currentEditor().commands.insertContent(letter);
        });
    }
    return { field, type };
  }

  it("shows a new note's title as a placeholder", async () => {
    const { field } = await openNote(NOTE);
    expect(field.value).toBe("");
    expect(field.placeholder).toBe("Untitled");
  });

  it("takes the whole first line of an untitled note, and only the first line", async () => {
    const { field, type } = await openNote(NOTE);
    await type("Tom & Sam");
    expect(field.value).toBe("Tom & Sam");
    await act(async () => {
      currentEditor().commands.splitBlock();
    });
    await type("Agenda");
    expect(field.value).toBe("Tom & Sam");
  });

  it("leaves a title written by hand alone", async () => {
    const { field, type } = await openNote({ ...NOTE, title: "Plans" });
    await type("First line");
    expect(field.value).toBe("Plans");
  });
});

it("finds the first line with text", () => {
  expect(extractTitleFromHtml("<p></p><p>Intro</p><h1>Later heading</h1>")).toBe("Intro");
  expect(extractTitleFromHtml("<ul><li><p>Milk</p></li><li><p>Eggs</p></li></ul>")).toBe("Milk");
  expect(extractTitleFromHtml("plain text")).toBe("plain text");
  expect(extractTitleFromHtml("<p>a &lt;b&gt; &amp;lt;</p>")).toBe("a <b> &lt;");
  expect(extractTitleFromHtml("<p></p>")).toBe("");
});

it("opens notes saved with older markup without adding an undo step", async () => {
  const saved =
    '<p>See <a target="_blank" rel="noopener noreferrer nofollow" class="text-primary underline" href="https://example.com">this</a></p>';
  await render(<RichTextEditor content={saved} />);
  expect(currentEditor().getText()).toBe("See this");
  expect(currentEditor().can().undo()).toBe(false);
});

it("keeps checklists and what is ticked", async () => {
  const onChange = vi.fn();
  await render(<RichTextEditor content="<p>Milk</p>" onChange={onChange} />);
  await act(async () => {
    currentEditor().commands.toggleTaskList();
  });
  await act(async () => container.querySelector<HTMLInputElement>('li input[type="checkbox"]')!.click());
  const saved = onChange.mock.lastCall?.[0] as string;
  expect(saved).toContain('data-checked="true"');

  await act(async () => root.unmount());
  root = createRoot(container);
  await render(<RichTextEditor content={saved} />);
  expect(container.querySelector<HTMLInputElement>('li input[type="checkbox"]')?.checked).toBe(true);
});

it("previews a version as formatted text", async () => {
  const version = {
    _id: "version-1",
    title: "Plans",
    content: "<h2>Agenda</h2><p>Some <strong>bold</strong> text</p>",
    createdAt: 0,
  };
  mocks.queries = { "versions:listVersions": [version], "versions:getVersion": version };
  await render(<VersionHistory noteId={NOTE_ID} onClose={vi.fn()} onRestore={vi.fn()} />);
  await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Preview Plans version"]')!.click());
  const preview = document.querySelector(".tiptap")!;
  expect(preview.querySelector("h2")?.textContent).toBe("Agenda");
  expect(preview.querySelector("strong")?.textContent).toBe("bold");
  expect(preview.getAttribute("contenteditable")).toBe("false");
});

it.each([
  ["example.com/a", "https://example.com/a"],
  [" https://example.com ", "https://example.com"],
  ["localhost:3000", "https://localhost:3000"],
  ["sam@example.com", "mailto:sam@example.com"],
  ["mailto:sam@example.com", "mailto:sam@example.com"],
  ["/notes", "/notes"],
  ["javascript:alert(1)", "https://javascript:alert(1)"],
  ["  ", ""],
])("turns %j into the link %j", (typed, href) => {
  expect(linkHref(typed)).toBe(href);
});
