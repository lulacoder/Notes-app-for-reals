// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { Preloaded } from "convex/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { KanbanPageClient } from "@/app/(dashboard)/kanban/KanbanPageClient";
import type { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import { openDocumentId } from "@/lib/open-document";

const BOARD = { _id: "board-1", title: "Launch" } as unknown as Doc<"kanbanBoards">;
const COLUMN = { _id: "todo", boardId: "board-1", title: "To do", order: 1000 } as unknown as Doc<"kanbanColumns">;
const CARD = {
  _id: "card-1",
  boardId: "board-1",
  columnId: "todo",
  title: "Write brief",
  order: 1000,
} as unknown as Doc<"kanbanCards">;

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("convex/react", () => ({
  useQuery: () => undefined,
  useMutation: () => Object.assign(vi.fn(), { withOptimisticUpdate: () => vi.fn() }),
  useConvexAuth: () => ({ isAuthenticated: false }),
}));
vi.mock("@convex-dev/better-auth/nextjs/client", () => ({
  usePreloadedAuthQuery: (preloaded: unknown) => (preloaded === "boards" ? [BOARD] : []),
}));
vi.mock("@/components/ui/toast-notification", () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let root: Root;
let container: HTMLDivElement;

beforeEach(async () => {
  // Matching every query is a phone with reduced motion, since jsdom can't animate.
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal(
    "DOMMatrixReadOnly",
    class {
      m41 = 0;
    },
  );
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () =>
    root.render(
      <div>
        <header>
          <button type="button">Account</button>
        </header>
        <main>
          <KanbanPageClient
            preloadedBoards={"boards" as unknown as Preloaded<typeof api.kanban.listBoards>}
            preloadedTags={"tags" as unknown as Preloaded<typeof api.tags.listTags>}
            initialBoardData={{ boardId: BOARD._id, columns: [COLUMN], cards: [CARD] }}
          />
        </main>
      </div>,
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

function find(selector: string) {
  const element = container.querySelector<HTMLElement>(selector);
  if (!element) throw new Error(`Missing ${selector}`);
  return element;
}

async function swipe(target: HTMLElement, distance: number) {
  function touch(type: string, x: number) {
    const touches = type === "touchend" ? [] : [{ clientX: x, clientY: 100 }];
    target.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { touches }));
  }
  await act(async () => {
    touch("touchstart", 200);
    for (const step of [0.25, 0.5, 0.75, 1]) touch("touchmove", 200 + distance * step);
    touch("touchend", 200 + distance);
  });
}

it("opens the boards drawer with a swipe and closes it with a swipe back", async () => {
  const drawer = find("[data-mobile-sidebar]");
  expect(drawer.hasAttribute("inert")).toBe(true);
  await swipe(find('[aria-label="Open task: Write brief"]'), 120);
  expect(drawer.getAttribute("role")).toBe("dialog");
  expect(drawer.getAttribute("aria-label")).toBe("Your boards");
  expect(drawer.hasAttribute("inert")).toBe(false);

  await swipe(drawer, -120);
  expect(drawer.getAttribute("role")).toBeNull();
  expect(drawer.hasAttribute("inert")).toBe(true);
});

it.each(["Drag Write brief", "Reorder To do column"])("leaves the drawer closed when dragging %s", async (label) => {
  await swipe(find(`[aria-label="${label}"]`), 120);
  expect(find("[data-mobile-sidebar]").getAttribute("role")).toBeNull();
});

it("keeps focus out of the page behind the open drawer, then returns it", async () => {
  const header = find("header");
  const trigger = find('[aria-label="Choose boards"]');
  trigger.focus();
  await act(async () => trigger.click());
  expect(document.activeElement).toBe(find("[data-mobile-sidebar]"));
  expect(header.hasAttribute("inert")).toBe(true);
  expect(trigger.closest("[inert]")).not.toBeNull();
  // The drawer, its backdrop, and everything around them stay usable.
  expect(find("[data-mobile-sidebar]").closest("[inert]")).toBeNull();
  expect(find("[data-mobile-sidebar-backdrop]").closest("[inert]")).toBeNull();

  await act(async () => find("[data-mobile-sidebar-backdrop]").click());
  expect(header.hasAttribute("inert")).toBe(false);
  expect(document.activeElement).toBe(trigger);
});

it("tells the assistant which board is shown when the address doesn't name one", async () => {
  expect(openDocumentId("/kanban")).toBe("board-1");
  await act(async () => root.render(null));
  expect(openDocumentId("/kanban")).toBeUndefined();
});
