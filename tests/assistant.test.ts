import { mockModel } from "@convex-dev/agent";
import type { LanguageModelV4Content, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { APICallError } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, components, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { describeError } from "../convex/aiGenerate";
import { snippet } from "../convex/aiTools";
import { decryptKey, encryptKey } from "../convex/lib/aiKeyCipher";
import { stepCostMicros } from "../convex/lib/aiModels";
import { createAllowance, MAX_OUTPUT_TOKENS } from "../convex/lib/aiAllowance";
import { RESERVED_MICROS } from "../convex/lib/aiUsage";
import { htmlToLines } from "../lib/html-utils";
import { currentMonth } from "../lib/month";
import { account, setup } from "./convex";

const provider = vi.hoisted(() => ({ model: undefined as unknown, keys: [] as string[] }));
vi.mock("@ai-sdk/anthropic", () => ({
  createAnthropic: ({ apiKey }: { apiKey: string }) => {
    provider.keys.push(`anthropic:${apiKey}`);
    return () => provider.model;
  },
}));
vi.mock("@ai-sdk/google", () => ({
  createGoogle: ({ apiKey }: { apiKey: string }) => {
    provider.keys.push(`google:${apiKey}`);
    return () => provider.model;
  },
}));

const TODAY = "Thursday, December 24, 2026";
const USER_KEY = "AIza-a-key-that-is-long-enough-9876";
type Test = ReturnType<typeof setup>;
type Client = Awaited<ReturnType<typeof account>>["client"];

function say(...steps: LanguageModelV4Content[][]) {
  const model = mockModel({ contentSteps: steps });
  provider.model = model;
  return model as typeof model & { doStreamCalls: { prompt: unknown; tools?: { name: string }[] }[] };
}

const text = (value: string): LanguageModelV4Content => ({ type: "text", text: value });
const call = (toolName: string, input: object): LanguageModelV4Content => ({
  type: "tool-call",
  toolCallId: `call-${toolName}`,
  toolName,
  input: JSON.stringify(input),
});

// Runs on real timers, since an open stream keeps itself alive with an interval that never ends.
const settle = (t: Test) => t.finishAllScheduledFunctions(() => {});

async function ask(t: Test, client: Client, question = "What did I write?", threadId?: string) {
  const sent = await client.mutation(api.ai.send, { question, threadId, today: TODAY });
  await settle(t);
  return sent.threadId;
}

async function saveKey(client: Client) {
  vi.stubGlobal("fetch", async () => new Response("{}"));
  await client.action(api.ai.saveKey, { provider: "google", apiKey: USER_KEY });
}

async function messages(client: Client, threadId: string) {
  const { page } = await client.query(api.ai.listMessages, {
    threadId,
    paginationOpts: { cursor: null, numItems: 50 },
  });
  return page;
}

async function chats(client: Client) {
  return (await client.query(api.ai.listChats, { paginationOpts: { cursor: null, numItems: 30 } })).page;
}

const appUsage = (t: Test) =>
  t.run(async (ctx) => (await ctx.db.query("aiUsage").collect()).find((usage) => usage.scope === "app"));

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "app-key");
  vi.stubEnv("AI_KEY_SECRET", "a-test-secret");
  vi.spyOn(console, "error").mockImplementation(() => {});
  provider.keys = [];
  say([text("Hello")]);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("asking the assistant", () => {
  it("looks up the user's notes and saves the conversation", async () => {
    const t = setup();
    const { client } = await account(t, "user");
    const noteId = await client.mutation(api.notes.createNote, { title: "Lisbon", content: "<p>Fly on Friday</p>" });
    const model = say(
      [call("search_notes", { query: "friday" })],
      [call("read_note", { id: noteId })],
      [text(`You fly on Friday, see [Lisbon](/notes/${noteId}).`)],
    );
    const threadId = await ask(t, client, "When do I fly?");

    const [question, answer] = await messages(client, threadId);
    expect(question).toMatchObject({ role: "user", text: "When do I fly?" });
    expect(answer).toMatchObject({ role: "assistant", status: "success" });
    expect(answer.text).toContain(`(/notes/${noteId})`);
    expect(JSON.stringify(model.doStreamCalls[1].prompt)).toContain("Fly on Friday");
    expect(await chats(client)).toEqual([{ threadId, title: "When do I fly?", running: false, error: null }]);
    expect(provider.keys).toEqual(["anthropic:app-key"]);
  });

  it("only offers tools that read", async () => {
    const t = setup();
    const { client } = await account(t, "user");
    const model = say([text("Hi")]);
    await ask(t, client);
    expect(model.doStreamCalls[0].tools?.map((tool) => tool.name).sort()).toEqual([
      "list_boards_and_canvases",
      "list_notes",
      "read_board",
      "read_canvas",
      "read_card",
      "read_note",
      "search_notes",
    ]);
  });

  it("carries earlier turns on as text and tells the model which page is open", async () => {
    const t = setup();
    const { client } = await account(t, "user");
    const other = (await account(t, "user")).client;
    const openId = await client.mutation(api.notes.createNote, { title: "Open page" });
    const privateId = await other.mutation(api.notes.createNote, { title: "Somebody else's" });
    say([call("list_notes", {})], [text("First answer")]);
    const threadId = await ask(t, client, "First question");

    const model = say([text("Second answer")]);
    await client.mutation(api.ai.send, { question: "Second question", threadId, openId, today: TODAY });
    await settle(t);
    const prompt = JSON.stringify(model.doStreamCalls[0].prompt);
    for (const expected of ["First question", "First answer", "Second question", "Open page", TODAY])
      expect(prompt).toContain(expected);
    expect(prompt).not.toContain("tool-result");

    const next = say([text("Third")]);
    await client.mutation(api.ai.send, { question: "And this?", threadId, openId: privateId, today: TODAY });
    await settle(t);
    expect(JSON.stringify(next.doStreamCalls[0].prompt)).not.toContain("Somebody else's");
  });

  it("answers one question at a time and rejects unusable ones", async () => {
    const t = setup();
    const { client } = await account(t, "user");
    await client.mutation(api.ai.send, { question: "One", today: TODAY });
    await expect(client.mutation(api.ai.send, { question: "Two", today: TODAY })).rejects.toThrow("AI_BUSY");
    await settle(t);
    await expect(client.mutation(api.ai.send, { question: "  ", today: TODAY })).rejects.toThrow("empty");
    await expect(client.mutation(api.ai.send, { question: "x".repeat(4001), today: TODAY })).rejects.toThrow(
      "AI_QUESTION_TOO_LONG",
    );
  });
});

it("lists every conversation, a page at a time", async () => {
  const t = setup();
  const { client, user } = await account(t, "user");
  await t.run(async (ctx) => {
    for (let index = 0; index < 31; index++)
      await ctx.db.insert("aiChats", {
        userId: user._id,
        threadId: `t${index}`,
        title: `Chat ${index}`,
        updatedAt: index,
      });
  });
  const first = await client.query(api.ai.listChats, { paginationOpts: { cursor: null, numItems: 30 } });
  expect(first.page.map((chat) => chat.threadId)).not.toContain("t0");
  const rest = await client.query(api.ai.listChats, {
    paginationOpts: { cursor: first.continueCursor, numItems: 30 },
  });
  const oldest = { threadId: "t0", title: "Chat 0", running: false, error: null };
  expect(rest).toMatchObject({ page: [oldest], isDone: true });
  expect(await client.query(api.ai.getChat, { threadId: "t0" })).toEqual(oldest);
});

describe("access", () => {
  it("keeps conversations private to their owner and to active accounts", async () => {
    const t = setup();
    const { client } = await account(t, "user");
    const other = (await account(t, "user")).client;
    const banned = (await account(t, "user", true)).client;
    const threadId = await ask(t, client);

    expect(await messages(other, threadId)).toEqual([]);
    expect(await chats(other)).toEqual([]);
    expect(await other.query(api.ai.getChat, { threadId })).toBeNull();
    await expect(other.mutation(api.ai.deleteChat, { threadId })).rejects.toThrow("unauthorized");
    await expect(other.mutation(api.ai.send, { threadId, question: "Hi", today: TODAY })).rejects.toThrow(
      "unauthorized",
    );
    await other.mutation(api.ai.stop, { threadId });
    for (const outsider of [banned, t]) {
      expect(await outsider.query(api.ai.status, { month: currentMonth() })).toBeNull();
      await expect(outsider.mutation(api.ai.send, { question: "Hi", today: TODAY })).rejects.toThrow(
        "Not authenticated",
      );
      await expect(outsider.action(api.ai.saveKey, { provider: "google", apiKey: USER_KEY })).rejects.toThrow(
        "Not authenticated",
      );
    }
    expect(await messages(client, threadId)).toHaveLength(2);
  });

  it("never reads another account's or deleted documents, whatever id the model asks for", async () => {
    const t = setup();
    const owner = await account(t, "user");
    const { client: other } = await account(t, "user");
    const note = await other.mutation(api.notes.createNote, { title: "Secret", content: "<p>password hunter2</p>" });
    const board = await other.mutation(api.kanban.createBoard, { title: "Secret board" });
    const canvas = await other.mutation(api.canvases.createCanvas, { title: "Secret canvas" });
    const trashed = await owner.client.mutation(api.notes.createNote, { title: "Old", content: "<p>hunter2</p>" });
    await owner.client.mutation(api.notes.softDeleteNote, { id: trashed });

    const userId = owner.user._id;
    expect(await t.query(internal.aiTools.searchNotes, { userId, query: "hunter2" })).toEqual({ notes: [] });
    expect(await t.query(internal.aiTools.listNotes, { userId })).toMatchObject({ total: 0, notes: [] });
    expect(await t.query(internal.aiTools.listBoardsAndCanvases, { userId })).toEqual({ boards: [], canvases: [] });
    for (const id of [note, trashed, board, "not-an-id"])
      expect(await t.query(internal.aiTools.readNote, { userId, id })).toHaveProperty("error");
    expect(await t.query(internal.aiTools.readBoard, { userId, id: board })).toHaveProperty("error");
    expect(await t.query(internal.aiTools.readCanvas, { userId, id: canvas })).toHaveProperty("error");
    expect(await t.query(internal.aiTools.describePage, { userId, id: note })).toBeNull();
  });

  it("deletes the conversation, and everything when the account goes", async () => {
    const t = setup();
    const admin = (await account(t, "admin")).client;
    const { client, user } = await account(t, "user");
    const gone = await ask(t, client, "Forget this");
    await client.mutation(api.ai.deleteChat, { threadId: gone });
    await settle(t);
    expect(await t.query(components.agent.threads.getThread, { threadId: gone })).toBeNull();

    const threadId = await ask(t, client, "Keep this");
    vi.stubGlobal("fetch", async () => new Response("{}"));
    await client.action(api.ai.saveKey, { provider: "google", apiKey: USER_KEY });
    await admin.mutation(api.admin.deleteUser, { userId: user._id });
    await settle(t);
    expect(await t.query(components.agent.threads.getThread, { threadId })).toBeNull();
    await t.run(async (ctx) => {
      expect(await ctx.db.query("aiChats").collect()).toEqual([]);
      expect(await ctx.db.query("aiKeys").collect()).toEqual([]);
      expect((await ctx.db.query("aiUsage").collect()).map((usage) => usage.scope)).toEqual(["app"]);
    });
  });
});

describe("free allowance", () => {
  it("counts questions for each user and stops at the limit", async () => {
    vi.stubEnv("AI_FREE_QUESTIONS_PER_MONTH", "2");
    const t = setup();
    const { client } = await account(t, "user");
    const other = (await account(t, "user")).client;
    await ask(t, client);
    expect((await client.query(api.ai.status, { month: currentMonth() }))?.free).toEqual({
      limit: 2,
      remaining: 1,
      paused: false,
    });
    await ask(t, client);
    await expect(client.mutation(api.ai.send, { question: "Third", today: TODAY })).rejects.toThrow("AI_LIMIT_REACHED");
    expect((await other.query(api.ai.status, { month: currentMonth() }))?.free?.remaining).toBe(2);
  });

  it("charges the real cost, and pauses for everyone once the app's budget is spent", async () => {
    vi.stubEnv("AI_MONTHLY_BUDGET_USD", "0.07");
    const t = setup();
    const { client } = await account(t, "user");
    const other = (await account(t, "user")).client;
    await ask(t, client);
    // The mock reports 3 input and 10 output tokens.
    expect((await appUsage(t))?.costMicros).toBe(stepCostMicros({ inputTokens: 3, outputTokens: 10 }));

    await t.run(async (ctx) => {
      const usage = (await ctx.db.query("aiUsage").collect()).find((item) => item.scope === "app");
      if (usage) await ctx.db.patch("aiUsage", usage._id, { costMicros: 11_000 });
    });
    expect((await other.query(api.ai.status, { month: currentMonth() }))?.free?.paused).toBe(true);
    await expect(other.mutation(api.ai.send, { question: "Hi", today: TODAY })).rejects.toThrow("AI_BUDGET_REACHED");
  });

  it("gives the question back when the provider turns the request down", async () => {
    const t = setup();
    const { client } = await account(t, "user");
    provider.model = mockModel({
      doGenerate: async () => Promise.reject(rejection(500)),
      doStream: async () => Promise.reject(rejection(400)),
    });
    const threadId = await ask(t, client);
    expect(await chats(client)).toEqual([expect.objectContaining({ threadId, running: false, error: "failed" })]);
    expect((await client.query(api.ai.status, { month: currentMonth() }))?.free?.remaining).toBe(30);
    expect((await appUsage(t))?.costMicros).toBe(0);
  });

  it("still charges for an answer stopped part way, so stopping can't earn free questions", async () => {
    const t = setup();
    const { client } = await account(t, "user");
    let threadId = "";
    provider.model = mockModel({
      doGenerate: async () => Promise.reject(new Error("unused")),
      doStream: async ({ abortSignal }) => {
        await client.mutation(api.ai.stop, { threadId });
        return {
          stream: new ReadableStream({
            start(controller) {
              controller.enqueue({ type: "stream-start", warnings: [] });
              controller.enqueue({ type: "text-start", id: "1" });
              controller.enqueue({ type: "text-delta", id: "1", delta: "Part of an answer. " });
              abortSignal?.addEventListener("abort", () => controller.error(abortSignal.reason));
            },
          }),
        };
      },
    });
    ({ threadId } = await client.mutation(api.ai.send, { question: "Long one", today: TODAY }));
    await settle(t);
    expect((await client.query(api.ai.status, { month: currentMonth() }))?.free?.remaining).toBe(29);
    // Its usage never came, so it counts as all the output it was allowed.
    const { costMicros = 0 } = (await appUsage(t)) ?? {};
    expect(costMicros).toBeGreaterThan(MAX_OUTPUT_TOKENS * 0.5);
    expect(costMicros).toBeLessThan(RESERVED_MICROS);
    expect(await chats(client)).toEqual([expect.objectContaining({ threadId, running: false, error: null })]);
  });

  it("wraps up an expensive answer before it costs more than was held for it", async () => {
    const t = setup();
    const { client } = await account(t, "user");
    const choices: unknown[] = [];
    const base = mockModel({
      contentSteps: [...Array.from({ length: 4 }, () => [call("list_notes", {})]), [text("Done")]],
    });
    provider.model = mockModel({
      doStream: async (options) => {
        choices.push(options.toolChoice?.type);
        const result = await base.doStream(options);
        const expensive = new TransformStream<LanguageModelV4StreamPart, LanguageModelV4StreamPart>({
          transform(part, controller) {
            const usage = {
              inputTokens: { total: 60_000, noCache: 60_000, cacheRead: 0, cacheWrite: 0 },
              outputTokens: { total: 8000, text: 10, reasoning: 7990 },
            };
            controller.enqueue(part.type === "finish" ? { ...part, usage } : part);
          },
        });
        return { ...result, stream: result.stream.pipeThrough(expensive) };
      },
    });
    await ask(t, client);
    // Each request costs $0.01, and the last one can cost up to $0.014.
    expect(choices).toEqual(["auto", "auto", "auto", "auto", "none"]);
    expect((await appUsage(t))?.costMicros).toBe(50_000);
  });

  it("limits how much one answer reads", async () => {
    const t = setup();
    const { client } = await account(t, "user");
    const id = await client.mutation(api.notes.createNote, { content: `<p>${"long text ".repeat(10_000)}</p>` });
    const reads = [0, 1, 2, 3].map((index) => ({
      ...call("read_note", { id, offset: index * 24_000 }),
      toolCallId: `read-${index}`,
    }));
    const model = say(reads, [text("Done")]);
    await ask(t, client);
    const results = JSON.stringify(model.doStreamCalls[1].prompt);
    expect(results.match(/long text/g)?.length).toBe((3 * 24_000) / "long text ".length);
    expect(results).toContain("There is no room left for this");
  });

  it("holds enough for the most expensive answer there can be", async () => {
    // Text where every byte is a token, requests that use all their output, and lookups side by side.
    for (const size of [2000, 7000, 24_000, 40_000]) {
      const allowance = createAllowance(null);
      const messages = [{ role: "user", content: "a".repeat(32_000) }];
      let inputTokens = 8000 + JSON.stringify(messages).length;
      let requests = 0;
      let last = false;
      while (!last) {
        last = allowance.startStep("b".repeat(2000), messages);
        requests += 1;
        allowance.endStep({ inputTokens, outputTokens: MAX_OUTPUT_TOKENS });
        const lookups = Array.from({ length: 5 }, () => allowance.lookUp(async () => "c".repeat(size)));
        const results = { role: "tool", content: await Promise.all(lookups) };
        messages.push({ role: "assistant", content: "" }, results as never);
        inputTokens += MAX_OUTPUT_TOKENS + JSON.stringify(results).length;
      }
      expect(requests).toBeGreaterThan(1);
      expect(allowance.costMicros()).toBeLessThanOrEqual(RESERVED_MICROS);
    }
  });

  it.each<[string, LanguageModelV4StreamPart]>([
    ["an error", { type: "error", error: { message: "Overloaded", statusCode: 529 } }],
    [
      "a lost connection",
      {
        type: "finish",
        finishReason: { unified: "interrupted", raw: undefined },
        usage: {
          inputTokens: { total: undefined, noCache: undefined, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: undefined, text: undefined, reasoning: undefined },
        },
      },
    ],
  ])("charges for an answer that broke off with %s, and says that it failed", async (_name, ending) => {
    const t = setup();
    const { client } = await account(t, "user");
    const parts: LanguageModelV4StreamPart[] = [
      { type: "stream-start", warnings: [] },
      { type: "text-start", id: "1" },
      { type: "text-delta", id: "1", delta: "Part of an answer. " },
      ending,
    ];
    provider.model = mockModel({
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            for (const part of parts) controller.enqueue(part);
            controller.close();
          },
        }),
      }),
    });
    await ask(t, client);
    expect((await client.query(api.ai.status, { month: currentMonth() }))?.free?.remaining).toBe(29);
    expect((await appUsage(t))?.costMicros).toBeGreaterThan(MAX_OUTPUT_TOKENS * 0.5);
    expect(await chats(client)).toEqual([expect.objectContaining({ running: false, error: "failed" })]);
  });

  it("is off until the app has a key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const t = setup();
    const { client } = await account(t, "user");
    expect(await client.query(api.ai.status, { month: currentMonth() })).toEqual({
      canAddKey: true,
      key: null,
      free: null,
    });
    await expect(client.mutation(api.ai.send, { question: "Hi", today: TODAY })).rejects.toThrow("AI_KEY_REQUIRED");
  });
});

describe("an answer that is no longer wanted", () => {
  it("never reaches the provider when stopped before it starts, and costs nothing", async () => {
    const t = setup();
    const { client } = await account(t, "user");
    await saveKey(client);
    const decrypt = crypto.subtle.decrypt.bind(crypto.subtle);
    let threadId = "";
    // The answer has already been found to be wanted when the key is decrypted.
    vi.spyOn(crypto.subtle, "decrypt").mockImplementationOnce(async (...args) => {
      await client.mutation(api.ai.stop, { threadId });
      return decrypt(...args);
    });
    const model = say([text("Too late")]);
    ({ threadId } = await client.mutation(api.ai.send, { question: "Stop me", today: TODAY }));
    await settle(t);
    expect(model.doStreamCalls).toHaveLength(0);
    expect(JSON.stringify(await messages(client, threadId))).not.toContain("Too late");
    expect(await chats(client)).toEqual([expect.objectContaining({ running: false, error: null })]);
  });

  it("never reaches the provider for an account banned or a conversation deleted meanwhile", async () => {
    const t = setup();
    const { client, user } = await account(t, "user");
    const model = say([text("Too late")]);
    const { threadId } = await client.mutation(api.ai.send, { question: "Hi", today: TODAY });
    await client.mutation(api.ai.deleteChat, { threadId });
    await settle(t);
    await client.mutation(api.ai.send, { question: "Hi", today: TODAY });
    await t.mutation(components.betterAuth.adapter.updateOne, {
      input: { model: "user", where: [{ field: "_id", value: user._id }], update: { banned: true } },
    });
    await settle(t);
    expect(model.doStreamCalls).toHaveLength(0);
    expect(await appUsage(t)).toMatchObject({ questions: 0, costMicros: 0 });
  });

  it("stops between lookups when the account is banned", async () => {
    const t = setup();
    const { client, user } = await account(t, "user");
    const base = mockModel({ contentSteps: [[call("list_notes", {})], [text("Too late")]] });
    let requests = 0;
    provider.model = mockModel({
      doStream: async (options) => {
        requests++;
        await t.mutation(components.betterAuth.adapter.updateOne, {
          input: { model: "user", where: [{ field: "_id", value: user._id }], update: { banned: true } },
        });
        return base.doStream(options);
      },
    });
    await ask(t, client);
    expect(requests).toBe(1);
  });

  it("is ended when it died without saying so", async () => {
    const t = setup();
    const { client } = await account(t, "user");
    const { threadId } = await client.mutation(api.ai.send, { question: "Hi", today: TODAY });
    const run = await t.run(async (ctx) => {
      for (const job of await ctx.db.system.query("_scheduled_functions").collect()) {
        if (job.name.includes("answer")) await ctx.scheduler.cancel(job._id);
      }
      return (await ctx.db.query("aiChats").first())?.runStartedAt;
    });
    await t.mutation(internal.ai.expireRun, { threadId, runStartedAt: (run ?? 0) - 1 });
    expect(await chats(client)).toEqual([expect.objectContaining({ running: true })]);
    // Runs as the scheduled job itself, which can't cancel its own schedule.
    await t.run(async (ctx) => {
      const chat = await ctx.db.query("aiChats").first();
      if (!chat?.runExpiryId) throw new Error("Missing expiry");
      await ctx.scheduler.cancel(chat.runExpiryId);
      const runExpiryId = await ctx.scheduler.runAfter(0, internal.ai.expireRun, { threadId, runStartedAt: run ?? 0 });
      await ctx.db.patch("aiChats", chat._id, { runExpiryId });
    });
    await settle(t);
    expect(await chats(client)).toEqual([expect.objectContaining({ running: false, error: "failed" })]);
  });

  it("leaves nothing behind when the account is deleted while it is written", async () => {
    const t = setup();
    const admin = (await account(t, "admin")).client;
    const { client, user } = await account(t, "user");
    const base = mockModel({ content: [text("Hello")] });
    provider.model = mockModel({
      doStream: async (options) => {
        await admin.mutation(api.admin.deleteUser, { userId: user._id });
        return base.doStream(options);
      },
    });
    await ask(t, client);
    const usage = await t.run((ctx) => ctx.db.query("aiUsage").collect());
    expect(usage.map((row) => row.scope)).toEqual(["app"]);
    expect(usage[0].costMicros).toBeLessThan(RESERVED_MICROS);
  });
});

it("never logs what was sent to the provider", async () => {
  const t = setup();
  const { client } = await account(t, "user");
  const failure = new APICallError({
    message: "Rejected",
    url: "https://example.com",
    requestBodyValues: { messages: [{ content: "PRIVATE NOTE" }] },
    statusCode: 400,
    isRetryable: false,
  });
  provider.model = mockModel({ doStream: async () => Promise.reject(failure) });
  await ask(t, client);
  const logged = vi.mocked(console.error).mock.calls.flat();
  expect(logged).toEqual(["Assistant answer failed: failed, AI_APICallError, status 400"]);
});

describe("the user's own key", () => {
  it("isn't saved when the account is deleted while the provider checks it", async () => {
    const t = setup();
    const admin = (await account(t, "admin")).client;
    const { client, user } = await account(t, "user");
    vi.stubGlobal("fetch", async () => {
      await admin.mutation(api.admin.deleteUser, { userId: user._id });
      return new Response("{}");
    });
    await expect(client.action(api.ai.saveKey, { provider: "google", apiKey: USER_KEY })).rejects.toThrow();
    expect(await t.run((ctx) => ctx.db.query("aiKeys").collect())).toEqual([]);
  });

  it("is checked, stored encrypted, used instead of the allowance, and removable", async () => {
    const t = setup();
    const { client } = await account(t, "user");
    const fetchKey = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}"));
    vi.stubGlobal("fetch", fetchKey);
    await client.action(api.ai.saveKey, { provider: "google", apiKey: ` ${USER_KEY}\n` });
    expect(fetchKey).toHaveBeenCalledWith(expect.stringContaining("generativelanguage.googleapis.com"), {
      headers: { "x-goog-api-key": USER_KEY },
    });

    const saved = await t.run((ctx) => ctx.db.query("aiKeys").collect());
    expect(saved).toHaveLength(1);
    expect(new TextDecoder().decode(saved[0].ciphertext)).not.toContain(USER_KEY);
    expect(await client.query(api.ai.status, { month: currentMonth() })).toMatchObject({
      key: { provider: "google", last4: "9876" },
    });

    await ask(t, client);
    expect(provider.keys).toEqual([`google:${USER_KEY}`]);
    expect((await client.query(api.ai.status, { month: currentMonth() }))?.free?.remaining).toBe(30);

    await client.mutation(api.ai.removeKey);
    expect((await client.query(api.ai.status, { month: currentMonth() }))?.key).toBeNull();
  });

  it("is refused when the provider rejects it, and unavailable without a server secret", async () => {
    const t = setup();
    const { client } = await account(t, "user");
    const save = () => client.action(api.ai.saveKey, { provider: "anthropic", apiKey: USER_KEY });
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 401 }));
    await expect(save()).rejects.toThrow("AI_KEY_INVALID");
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 503 }));
    await expect(save()).rejects.toThrow("AI_PROVIDER_UNREACHABLE");
    await expect(client.action(api.ai.saveKey, { provider: "google", apiKey: "short" })).rejects.toThrow(
      "AI_KEY_INVALID",
    );
    vi.stubEnv("AI_KEY_SECRET", "");
    await expect(save()).rejects.toThrow("AI_KEYS_UNAVAILABLE");
  });

  it("can only be decrypted for the account it belongs to", async () => {
    const encrypted = await encryptKey("secret", "user-1", "google", USER_KEY);
    expect(await decryptKey("secret", "user-1", "google", encrypted)).toBe(USER_KEY);
    await expect(decryptKey("secret", "user-2", "google", encrypted)).rejects.toThrow();
    await expect(decryptKey("other", "user-1", "google", encrypted)).rejects.toThrow();
  });
});

describe("what the assistant reads", () => {
  it("reads boards and canvases as text with links", async () => {
    const t = setup();
    const { client, user } = await account(t, "user");
    const userId = user._id;
    const boardId = await client.mutation(api.kanban.createBoard, { title: "Launch" });
    const [column] = await client.query(api.kanban.listColumns, { boardId });
    const cardId: Id<"kanbanCards"> = await client.mutation(api.kanban.createCard, {
      boardId,
      columnId: column._id,
      title: "Write brief",
    });
    const board = await t.query(internal.aiTools.readBoard, { userId, id: boardId });
    expect(board).toMatchObject({ title: "Launch" });
    expect("text" in board && board.text).toContain(`- Write brief [/kanban?board=${boardId}&card=${cardId}]`);

    const canvasId = await client.mutation(api.canvases.createCanvas, { title: "Ideas" });
    const base = { x: 0, y: 0, stroke: "#000000", strokeWidth: 2 };
    await client.mutation(api.canvases.updateCanvas, {
      id: canvasId,
      content: JSON.stringify({
        shapes: [{ ...base, id: "1", type: "sticky", width: 100, height: 100, text: "Buy stamps", colorIndex: 0 }],
      }),
    });
    expect(await t.query(internal.aiTools.readCanvas, { userId, id: canvasId })).toMatchObject({
      text: "- Buy stamps",
    });
  });

  it("shortens a long card description on its board, and reads all of it from the card", async () => {
    const t = setup();
    const { client, user } = await account(t, "user");
    const other = (await account(t, "user")).user;
    const boardId = await client.mutation(api.kanban.createBoard, { title: "Launch" });
    const [column] = await client.query(api.kanban.listColumns, { boardId });
    const id: Id<"kanbanCards"> = await client.mutation(api.kanban.createCard, {
      boardId,
      columnId: column._id,
      title: "Details",
      description: `<p>${"a".repeat(400)} The deadline is firm</p>`,
    });
    const board = JSON.stringify(await t.query(internal.aiTools.readBoard, { userId: user._id, id: boardId }));
    expect(board).toContain("aaa…");
    expect(board).not.toContain("deadline");
    const read = (userId: string) => t.query(internal.aiTools.readCard, { userId, id });
    expect(await read(user._id)).toMatchObject({ board: "Launch", text: expect.stringContaining("deadline is firm") });
    expect(await read(other._id)).toHaveProperty("error");
    await client.mutation(api.kanban.softDeleteBoard, { id: boardId });
    expect(await read(user._id)).toHaveProperty("error");
  });

  it("reads a board of long cards in parts, and stops listing very large canvases", async () => {
    const t = setup();
    const { client, user } = await account(t, "user");
    const userId = user._id;
    const boardId = await client.mutation(api.kanban.createBoard, { title: "Big" });
    const [column] = await client.query(api.kanban.listColumns, { boardId });
    await t.run(async (ctx) => {
      const base = { userId, createdAt: 1, updatedAt: 1 };
      for (let order = 0; order < 100; order++) {
        const card = { boardId, columnId: column._id, title: `Card ${order}`, description: "b".repeat(1000), order };
        await ctx.db.insert("kanbanCards", { ...base, ...card });
      }
      for (let index = 0; index < 8; index++) {
        await ctx.db.insert("canvases", { ...base, title: `Canvas ${index}`, content: "c".repeat(900_000) });
      }
    });
    let read = "";
    let offset: number | undefined = 0;
    while (offset !== undefined) {
      const part: { error: string } | { text: string; nextOffset?: number } = await t.query(
        internal.aiTools.readBoard,
        {
          userId,
          id: boardId,
          offset,
        },
      );
      if ("error" in part) throw new Error(part.error);
      read += part.text;
      offset = part.nextOffset;
    }
    expect([...read.matchAll(/- Card (\d+)/g)].map((match) => Number(match[1]))).toEqual([...Array(100).keys()]);
    const listed = await t.query(internal.aiTools.listBoardsAndCanvases, { userId });
    expect(listed.canvases).toHaveLength(5);
    expect(listed).toHaveProperty("note");
  });

  it("lists boards and canvases behind a full page of trash", async () => {
    const t = setup();
    const { user } = await account(t, "user");
    await t.run(async (ctx) => {
      for (let index = 0; index < 61; index++) {
        const times = { createdAt: 1, updatedAt: index };
        const document = { userId: user._id, title: `${index}`, isDeleted: index > 0, ...times };
        await ctx.db.insert("kanbanBoards", document);
        await ctx.db.insert("canvases", { ...document, content: "" });
      }
    });
    const listed = await t.query(internal.aiTools.listBoardsAndCanvases, { userId: user._id });
    expect(listed.boards.map((board) => board.title)).toEqual(["0"]);
    expect(listed.canvases.map((canvas) => canvas.title)).toEqual(["0"]);
    expect(listed).not.toHaveProperty("note");
  });

  it("stops reading a board whose titles are very large", async () => {
    const t = setup();
    const { client, user } = await account(t, "user");
    const boardId = await client.mutation(api.kanban.createBoard, { title: "Big" });
    const [column] = await client.query(api.kanban.listColumns, { boardId });
    await t.run(async (ctx) => {
      for (let order = 0; order < 8; order++) {
        const card = { boardId, columnId: column._id, title: `${order}${"t".repeat(800_000)}`, order };
        await ctx.db.insert("kanbanCards", { ...card, userId: user._id, createdAt: 1, updatedAt: 1 });
      }
    });
    const board = await t.query(internal.aiTools.readBoard, { userId: user._id, id: boardId });
    expect(board).toHaveProperty("note");
    expect("text" in board && board.text.match(/^- /gm)).toHaveLength(6);
  });

  it("keeps parts the same size in every script, without splitting a character", async () => {
    const t = setup();
    const { client, user } = await account(t, "user");
    const content = "ሰላም😀 ".repeat(3000);
    const id = await client.mutation(api.notes.createNote, { content: `<p>${content}</p>` });
    const first = await t.query(internal.aiTools.readNote, { userId: user._id, id });
    if (!("text" in first)) throw new Error("Missing note");
    expect(new TextEncoder().encode(first.text).length).toBeLessThanOrEqual(24_000);
    expect(content.startsWith(first.text)).toBe(true);
    expect(first.text.isWellFormed()).toBe(true);
    expect(first.nextOffset).toBe(first.text.length);
  });

  it("reads a long note in parts", async () => {
    const t = setup();
    const { client, user } = await account(t, "user");
    const id = await client.mutation(api.notes.createNote, { content: `<p>${"a".repeat(30_000)}</p><p>The end</p>` });
    const first = await t.query(internal.aiTools.readNote, { userId: user._id, id });
    if (!("text" in first)) throw new Error("Missing note");
    const second = await t.query(internal.aiTools.readNote, { userId: user._id, id, offset: first.nextOffset });
    expect("text" in second && second.text.endsWith("The end")).toBe(true);
    expect(second).not.toHaveProperty("nextOffset");
  });

  it("keeps the structure of a note and finds the matching passage", () => {
    expect(
      htmlToLines(
        '<h2>Plan</h2><p>Tom &amp; me</p><ul><li><p>One</p></li><li>Two</li></ul><ul data-type="taskList"><li data-checked="true"><label><input></label><div><p>Done</p></div></li></ul>',
      ),
    ).toBe("## Plan\nTom & me\n- One\n- Two\n- [x] Done");
    expect(snippet(`${"filler ".repeat(100)}the passport number`, "passport")).toMatch(/^….*passport number$/);
  });
});

function rejection(statusCode: number, responseBody = "") {
  return new APICallError({
    message: "Rejected",
    url: "https://example.com",
    requestBodyValues: {},
    statusCode,
    responseBody,
    isRetryable: false,
  });
}

it("explains provider errors", () => {
  expect(describeError(rejection(401))).toBe("key_rejected");
  expect(describeError(rejection(400, "API key not valid. Please pass a valid API key."))).toBe("key_rejected");
  expect(describeError(rejection(400, "Your credit balance is too low"))).toBe("out_of_credit");
  expect(describeError(rejection(429))).toBe("rate_limited");
  expect(describeError(rejection(429, "You exceeded your current quota, please check your plan and billing"))).toBe(
    "rate_limited",
  );
  expect(describeError(rejection(500))).toBe("failed");
  // Reported after the answer started.
  expect(describeError({ message: "Slow down", statusCode: 429 })).toBe("rate_limited");
  expect(describeError(new Error("Anything else"))).toBe("failed");
});
