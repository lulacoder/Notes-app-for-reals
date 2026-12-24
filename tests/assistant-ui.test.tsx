// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { getFunctionName, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { HotkeyManager } from "@tanstack/react-hotkeys";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AssistantKeySection } from "@/components/assistant/AssistantKeySection";
import { AssistantMarkdown } from "@/components/assistant/AssistantMarkdown";
import { AssistantPanel, type AssistantStatus } from "@/components/assistant/AssistantPanel";
import { GlobalHotkeys } from "@/components/GlobalHotkeys";
import { isDocumentLink } from "@/lib/assistant";
import { openDocumentId } from "@/lib/open-document";
import { useAssistant, type Assistant } from "@/lib/use-assistant";
import { useAssistantStatus } from "@/lib/use-assistant-status";

const mocks = vi.hoisted(() => ({
  queries: {} as Record<string, unknown>,
  call: vi.fn(),
  error: vi.fn(),
  messages: [] as unknown[],
  messageStatus: "Exhausted",
  chatStatus: "Exhausted",
  loadMoreChats: vi.fn(),
  wide: true,
}));

vi.mock("next/navigation", () => ({ usePathname: () => "/notes/abc123", useRouter: () => ({}) }));
vi.mock("next-themes", () => ({ useTheme: () => ({}) }));
vi.mock("convex/react", () => {
  const callable = (reference: FunctionReference<"mutation" | "action">) => (args: unknown) =>
    mocks.call(getFunctionName(reference), args);
  return {
    useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
    useConvexConnectionState: () => ({ isWebSocketConnected: true }),
    useQuery: (reference: FunctionReference<"query">, args: unknown) => {
      if (args === "skip") return undefined;
      const result = mocks.queries[getFunctionName(reference)];
      return typeof result === "function" ? result(args) : result;
    },
    usePaginatedQuery: (reference: FunctionReference<"query">) => ({
      results: mocks.queries[getFunctionName(reference)],
      status: mocks.chatStatus,
      loadMore: mocks.loadMoreChats,
    }),
    useMutation: callable,
    useAction: callable,
  };
});
vi.mock("@convex-dev/agent/react", () => ({
  useUIMessages: () => ({ results: mocks.messages, status: mocks.messageStatus, loadMore: vi.fn() }),
  useSmoothText: (text: string) => [text],
}));
vi.mock("@/components/ui/toast-notification", () => ({ useToast: () => ({ error: mocks.error }) }));
vi.mock("@/lib/use-media-query", () => ({ useMediaQuery: () => mocks.wide }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
let container: HTMLDivElement;
let root: Root;

const FREE: AssistantStatus = { canAddKey: true, key: null, free: { limit: 30, remaining: 12, paused: false } };

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mocks.messages = [];
  mocks.messageStatus = "Exhausted";
  mocks.chatStatus = "Exhausted";
  mocks.wide = true;
  mocks.queries = { "ai:listChats": [], "ai:status": FREE };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  HotkeyManager.resetInstance();
  vi.restoreAllMocks();
});

const find = <T extends Element>(selector: string) => container.querySelector<T>(selector)!;

function type(field: HTMLInputElement | HTMLTextAreaElement, value: string) {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), "value")!.set!.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

function pressEnter(field: HTMLElement, options: KeyboardEventInit = {}) {
  field.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true, ...options }));
}

describe("answers", () => {
  it("shows HTML, images and outside links as text, and links only to the user's documents", async () => {
    const text = [
      "See [Trip](/notes/abc123) & [Board](/kanban?board=b1&card=c2).",
      "![logo](https://evil.example/p.png) [Click](https://evil.example/?d=secret) <img src=x onerror=alert(1)>",
      "[a](javascript:alert(1)) [b](//evil.example) [c](/api/auth/sign-out) https://evil.example/auto",
    ].join("\n\n");
    await act(async () => root.render(<AssistantMarkdown text={text} />));

    const links = [...container.querySelectorAll("a")].map((link) => link.getAttribute("href"));
    expect(links).toEqual(["/notes/abc123", "/kanban?board=b1&card=c2"]);
    expect(container.querySelectorAll("img, script, iframe")).toHaveLength(0);
    expect(container.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(container.textContent).toContain("Click (https://evil.example/?d=secret)");
    expect(container.textContent).toContain("Trip & Board");
  });

  it("shows deeply nested text without failing", async () => {
    for (const depth of [100, 2048, 16_000]) {
      await act(async () => root.render(<AssistantMarkdown text={`${"> ".repeat(depth)}deep`} />));
      expect(container.textContent).toContain("deep");
    }
  });

  it("recognizes only document pages", () => {
    expect(["/notes/a1", "/canvas/a1", "/kanban?board=a1"].every(isDocumentLink)).toBe(true);
    expect(["/notes/", "/notes/a1?x=1", "/notes/a1/../../admin", "https://x.test/notes/a1"].some(isDocumentLink)).toBe(
      false,
    );
    expect(openDocumentId("/canvas/c1")).toBe("c1");
    expect(openDocumentId("/notes")).toBeUndefined();
  });
});

describe("the panel", () => {
  let assistant: Assistant;
  let toggle: () => void;

  // Holds the assistant's state and opens the panel as the dashboard does.
  function Page({ closed, status = FREE }: { closed?: boolean; status?: AssistantStatus }) {
    const [open, setOpen] = useState(!closed);
    assistant = useAssistant();
    toggle = () => setOpen((value) => !value);
    return (
      <>
        <GlobalHotkeys isAdmin={false} onOpenShortcuts={() => {}} onToggleAssistant={toggle} />
        <button onClick={toggle}>Ask</button>
        {open && <AssistantPanel status={status} assistant={assistant} onClose={toggle} />}
      </>
    );
  }

  const openChat = (threadId: string) => act(async () => assistant.open(threadId));
  const togglePanel = () => act(async () => toggle());
  /** Leaves each request unanswered until the test answers it. */
  function holdRequests() {
    const requests: { resolve: (value?: unknown) => void; reject: (error: unknown) => void }[] = [];
    mocks.call.mockImplementation(() => new Promise((resolve, reject) => requests.push({ resolve, reject })));
    return requests;
  }

  const field = () => document.querySelector("textarea")!;
  async function askQuestion(question: string) {
    await act(async () => type(field(), question));
    await act(async () => pressEnter(field()));
  }
  const pressToggle = () =>
    act(async () =>
      document.activeElement?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "j", code: "KeyJ", ctrlKey: true, bubbles: true, cancelable: true }),
      ),
    );

  const render = (status: AssistantStatus) => act(async () => root.render(<Page status={status} />));

  it("asks on Enter, but not on Shift+Enter or while a word is being composed", async () => {
    mocks.call.mockResolvedValue({ threadId: "t1" });
    await render(FREE);
    const field = find<HTMLTextAreaElement>("textarea");
    await act(async () => type(field, "  When do I fly?  "));
    await act(async () => pressEnter(field, { shiftKey: true }));
    await act(async () => pressEnter(field, { isComposing: true }));
    expect(mocks.call).not.toHaveBeenCalled();

    await act(async () => pressEnter(field));
    expect(mocks.call).toHaveBeenCalledExactlyOnceWith(
      "ai:send",
      expect.objectContaining({ question: "When do I fly?", threadId: undefined }),
    );
    expect(field.value).toBe("");
  });

  it("gives the question back when it could not be sent", async () => {
    mocks.call.mockRejectedValue(new ConvexError("AI_LIMIT_REACHED"));
    await render(FREE);
    const field = find<HTMLTextAreaElement>("textarea");
    await act(async () => type(field, "When do I fly?"));
    await act(async () => pressEnter(field));
    expect(field.value).toBe("When do I fly?");
    expect(mocks.error).toHaveBeenCalledWith(
      "Could not send your question",
      "You've used this month's free questions.",
    );
  });

  it("keeps the draft when the window crosses the width where the layout changes", async () => {
    await render(FREE);
    await act(async () => type(field(), "Half a question"));
    mocks.wide = false;
    await render(FREE);
    expect(document.querySelector("[role=dialog]")).not.toBeNull();
    expect(field().value).toBe("Half a question");
  });

  it("leaves another conversation alone when a question sent before arrives or fails", async () => {
    const requests = holdRequests();
    await render(FREE);
    await askQuestion("First");
    await openChat("other");
    await act(async () => type(field(), "Newer draft"));
    await act(async () => requests[0].resolve({ threadId: "t1" }));
    expect(assistant.threadId).toBe("other");
    expect(field().value).toBe("Newer draft");

    await openChat("t1");
    await askQuestion("Second");
    await openChat("other");
    await act(async () => requests[1].reject(new Error("Offline")));
    expect(field().value).toBe("Newer draft");
    await openChat("t1");
    expect(field().value).toBe("Second");
  });

  it("doesn't move from a second new conversation to the first one", async () => {
    const requests = holdRequests();
    await render(FREE);
    await askQuestion("First");
    await openChat("other");
    await act(async () => assistant.openNew());
    await act(async () => type(field(), "Unrelated"));
    await act(async () => requests[0].resolve({ threadId: "t1" }));
    expect(assistant.threadId).toBeNull();
    expect(field().value).toBe("Unrelated");
    // An unsent draft is still there after looking at something else.
    await openChat("t1");
    await act(async () => assistant.openNew());
    expect(field().value).toBe("Unrelated");
  });

  it("keeps track of a question while the panel is closed", async () => {
    const requests = holdRequests();
    await render(FREE);
    await askQuestion("First");
    await togglePanel();
    await togglePanel();
    await act(async () => type(field(), "And then?"));
    await act(async () => pressEnter(field()));
    expect(requests).toHaveLength(1);
    await act(async () => requests[0].resolve({ threadId: "t1" }));
    expect(assistant.threadId).toBe("t1");
    expect(field().value).toBe("And then?");

    await act(async () => pressEnter(field()));
    await togglePanel();
    await act(async () => requests[1].reject(new Error("Failed")));
    await togglePanel();
    expect(field().value).toBe("And then?");
  });

  it("only closes the conversation that was deleted", async () => {
    await render(FREE);
    await openChat("b");
    await act(async () => assistant.forget("a"));
    expect(assistant.threadId).toBe("b");
    await act(async () => assistant.forget("b"));
    expect(assistant.threadId).toBeNull();
  });

  it("keeps the question while offline and says so", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    await render(FREE);
    await askQuestion("Am I online?");
    expect(mocks.call).not.toHaveBeenCalled();
    expect(field().value).toBe("Am I online?");
    expect(container.textContent).toContain("Reconnect to ask.");
  });

  it.each([true, false])("closes with its shortcut and returns the focus (wide: %s)", async (wide) => {
    mocks.wide = wide;
    await act(async () => root.render(<Page closed />));
    const button = find<HTMLButtonElement>("button");
    button.focus();
    await pressToggle();
    expect(document.activeElement).toBe(field());
    await pressToggle();
    expect(document.querySelector("textarea")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("announces how an answer ended, once", async () => {
    const announced = () => find("[role=status]").textContent;
    const chat = { threadId: "t1", title: "First", running: true, error: null as string | null };
    const answer = (chatNow: Partial<typeof chat>, status: string) => {
      mocks.queries["ai:listChats"] = [{ ...chat, ...chatNow }];
      mocks.messages = [{ key: "1", role: "assistant", text: "You fly on", parts: [], status }];
    };
    mocks.call.mockImplementation(async () => {
      answer({}, "streaming");
      return { threadId: "t1" };
    });
    await render(FREE);
    expect(announced()).toBe("");
    await askQuestion("First");
    expect(announced()).toBe("Answering");

    // It ends while the panel is closed.
    await togglePanel();
    answer({ running: false }, "success");
    const [messages, status] = [mocks.messages, mocks.messageStatus];
    mocks.messages = [];
    mocks.messageStatus = "LoadingFirstPage";
    await togglePanel();
    expect(announced()).toBe("");
    mocks.messages = messages;
    mocks.messageStatus = status;
    await render(FREE);
    expect(announced()).toBe("Answer ready");
    await openChat("other");
    expect(announced()).toBe("");
    await openChat("t1");
    expect(announced()).toBe("");

    await askQuestion("Stop this one");
    expect(announced()).toBe("Answering");
    answer({ running: false }, "failed");
    await render(FREE);
    expect(announced()).toBe("Answer stopped");
  });

  it("reaches older conversations from the menu, and knows one that isn't listed", async () => {
    mocks.queries["ai:listChats"] = [{ threadId: "t1", title: "Recent", running: false, error: null }];
    mocks.queries["ai:getChat"] = ({ threadId }: { threadId: string }) => ({
      threadId,
      title: "Long ago",
      running: false,
      error: "refused",
    });
    mocks.chatStatus = "CanLoadMore";
    await render(FREE);
    await openChat("t1");
    expect(find("h2").textContent).toBe("Recent");
    await openChat("t0");
    expect(find("h2").textContent).toBe("Long ago");
    expect(find("[role=alert]").textContent).toContain("couldn't answer that");

    const press = (target: Element, key: string) =>
      act(async () => target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
    await press(find("[aria-label='Past conversations']"), "Enter");
    const items = () => [...document.querySelectorAll<HTMLElement>("[role=menuitem]")];
    await act(async () => items().at(-1)!.click());
    expect(mocks.loadMoreChats).toHaveBeenCalledExactlyOnceWith(30);
    // Still open, to show them.
    expect(items().at(-1)?.textContent).toBe("Show older conversations");
  });

  it("gives free questions back when the month changes, without closing", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-31T23:59:30Z") });
    try {
      let loaded = true;
      const used: AssistantStatus = { ...FREE, free: { limit: 30, remaining: 0, paused: false } };
      mocks.queries["ai:status"] = ({ month }: { month: string }) =>
        month === "2026-12" ? used : loaded ? FREE : undefined;
      function MonthPage() {
        const status = useAssistantStatus();
        return status && <Page status={status} />;
      }
      await act(async () => root.render(<MonthPage />));
      const input = field();
      expect(input.disabled).toBe(true);
      loaded = false;
      await act(async () => vi.advanceTimersByTime(60_000));
      expect(field()).toBe(input);
      loaded = true;
      await act(async () => root.render(<MonthPage />));
      expect(field()).toBe(input);
      expect(input.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("points to adding a key when nothing is left", async () => {
    await render({ ...FREE, free: { limit: 30, remaining: 0, paused: false } });
    expect(find<HTMLTextAreaElement>("textarea").disabled).toBe(true);
    expect(container.textContent).toContain("You've used this month's free questions.");
    expect(find("a[href='/account#assistant']").textContent).toBe("Add your own key");
  });

  it("names the provider that gets the user's notes", async () => {
    await render(FREE);
    expect(container.textContent).toContain("are sent to Anthropic.");
    await render({ ...FREE, key: { provider: "google", last4: "wxyz" } });
    expect(container.textContent).toContain("are sent to Google.");
    expect(container.textContent).toContain("Using your Gemini key.");
  });
});

describe("the key form", () => {
  const submit = () =>
    act(async () => find("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

  it("requires accepting the free tier's terms for Gemini only", async () => {
    await act(async () => root.render(<AssistantKeySection />));
    expect(find<HTMLInputElement>("input[name=accept]").required).toBe(true);
    expect(container.textContent).toContain("Don’t use the free tier with private notes");
    await act(async () => find<HTMLInputElement>("input[value=anthropic]").click());
    expect(find("input[name=accept]")).toBeNull();
    expect(container.textContent).toContain("Claude Console");
  });

  it("explains a key that was not accepted, and keeps it for correcting", async () => {
    mocks.call.mockRejectedValue(new ConvexError("AI_KEY_INVALID"));
    await act(async () => root.render(<AssistantKeySection />));
    await act(async () => find<HTMLInputElement>("input[value=anthropic]").click());
    const field = find<HTMLInputElement>("input[name=apiKey]");
    field.value = "sk-ant-wrong";
    await submit();
    expect(mocks.call).toHaveBeenCalledWith("ai:saveKey", { provider: "anthropic", apiKey: "sk-ant-wrong" });
    expect(find("[role=alert]").textContent).toContain("That key was not accepted.");
    expect(field.value).toBe("sk-ant-wrong");
  });

  it("is hidden when the assistant isn't set up", async () => {
    mocks.queries["ai:status"] = { canAddKey: false, key: null, free: null } satisfies AssistantStatus;
    await act(async () => root.render(<AssistantKeySection />));
    expect(container.innerHTML).toBe("");
  });
});
