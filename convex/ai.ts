import { abortStream, createThread, listUIMessages, saveMessage, syncStreams, vStreamArgs } from "@convex-dev/agent";
import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { getActiveIdentity, isActiveUser } from "./lib/activeIdentity";
import { encryptKey } from "./lib/aiKeyCipher";
import { AI_MODELS, aiError, aiProvider, type AiError, type AiProvider } from "./lib/aiModels";
import { aiSettings } from "./lib/aiSettings";
import { freeAllowance, reserveFreeQuestion, settleFreeQuestion } from "./lib/aiUsage";

const MAX_QUESTION_LENGTH = 4000;
const TITLE_LENGTH = 60;
// An answer stops by itself well before this, so a run this old has died.
const RUN_EXPIRY = 5 * 60 * 1000;

async function requireUserId(ctx: QueryCtx | MutationCtx): Promise<string> {
  const identity = await getActiveIdentity(ctx);
  if (!identity) throw new Error("Not authenticated");
  return identity.subject;
}

function findKey(ctx: QueryCtx | MutationCtx, userId: string) {
  return ctx.db
    .query("aiKeys")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
}

async function findChat(ctx: QueryCtx | MutationCtx, userId: string, threadId: string) {
  const chat = await ctx.db
    .query("aiChats")
    .withIndex("by_thread", (q) => q.eq("threadId", threadId))
    .unique();
  return chat?.userId === userId ? chat : null;
}

function chatSummary({ threadId, title, runStartedAt, error }: Doc<"aiChats">) {
  return { threadId, title, running: runStartedAt !== undefined, error: error ?? null };
}

/** What the current user can do with the assistant. */
export const status = query({
  // The month on the user's clock, so that this runs again when it changes. It only decides which
  // month is shown: asking a question goes by the server's clock.
  args: { month: v.string() },
  handler: async (ctx, { month }) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) return null;
    const canAddKey = aiSettings().keySecret !== null;
    const saved = canAddKey ? await findKey(ctx, identity.subject) : null;
    return {
      canAddKey,
      key: saved && { provider: saved.provider, last4: saved.last4 },
      free: await freeAllowance(ctx, identity.subject, month),
    };
  },
});

export const listChats = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity) return { page: [], isDone: true, continueCursor: "" };
    const chats = await ctx.db
      .query("aiChats")
      .withIndex("by_user_updated", (q) => q.eq("userId", identity.subject))
      .order("desc")
      .paginate(paginationOpts);
    return { ...chats, page: chats.page.map(chatSummary) };
  },
});

export const getChat = query({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    const identity = await getActiveIdentity(ctx);
    const chat = identity && (await findChat(ctx, identity.subject, threadId));
    return chat && chatSummary(chat);
  },
});

export const listMessages = query({
  args: { threadId: v.string(), paginationOpts: paginationOptsValidator, streamArgs: vStreamArgs },
  handler: async (ctx, args) => {
    const identity = await getActiveIdentity(ctx);
    if (!identity || !(await findChat(ctx, identity.subject, args.threadId))) {
      return { page: [], isDone: true, continueCursor: "", streams: undefined };
    }
    const messages = await listUIMessages(ctx, components.agent, args);
    const streams = await syncStreams(ctx, components.agent, args);
    return { ...messages, streams };
  },
});

export const send = mutation({
  args: {
    // Omitted to start a new conversation.
    threadId: v.optional(v.string()),
    question: v.string(),
    // The note, canvas or board the user is looking at.
    openId: v.optional(v.string()),
    // The user's date in words, as the server doesn't know their time zone.
    today: v.string(),
  },
  handler: async (ctx, args): Promise<{ threadId: string }> => {
    const userId = await requireUserId(ctx);
    const question = args.question.trim();
    if (!question) throw new Error("Question cannot be empty");
    if (question.length > MAX_QUESTION_LENGTH) throw new ConvexError("AI_QUESTION_TOO_LONG");

    const now = Date.now();
    const running = await ctx.db
      .query("aiChats")
      .withIndex("by_user_run", (q) => q.eq("userId", userId).gt("runStartedAt", now - RUN_EXPIRY))
      .first();
    if (running) throw new ConvexError("AI_BUSY");

    let chat: Doc<"aiChats"> | null = null;
    if (args.threadId !== undefined) {
      chat = await findChat(ctx, userId, args.threadId);
      if (!chat) throw new Error("Conversation not found or unauthorized");
    }
    const usesOwnKey = aiSettings().keySecret !== null && (await findKey(ctx, userId)) !== null;
    const freeMonth = usesOwnKey ? null : await reserveFreeQuestion(ctx, userId);

    const title = question.replace(/\s+/g, " ").slice(0, TITLE_LENGTH);
    const threadId = chat?.threadId ?? (await createThread(ctx, components.agent, { userId, title }));
    const { messageId, message } = await saveMessage(ctx, components.agent, { threadId, userId, prompt: question });
    await ctx.scheduler.runAfter(0, internal.aiGenerate.answer, {
      userId,
      threadId,
      promptMessageId: messageId,
      runStartedAt: now,
      freeMonth,
      openId: args.openId,
      today: args.today.slice(0, 60),
    });
    const runExpiryId = await ctx.scheduler.runAfter(RUN_EXPIRY, internal.ai.expireRun, {
      threadId,
      runStartedAt: now,
    });
    const run = { updatedAt: now, runStartedAt: now, runOrder: message.order, runExpiryId, error: undefined };
    if (chat) await ctx.db.patch("aiChats", chat._id, run);
    else await ctx.db.insert("aiChats", { userId, threadId, title, ...run });
    return { threadId };
  },
});

export const stop = mutation({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    const userId = await requireUserId(ctx);
    const chat = await findChat(ctx, userId, threadId);
    if (chat) await stopRun(ctx, chat);
  },
});

async function clearRun(ctx: MutationCtx, chat: Doc<"aiChats">, error?: AiError) {
  if (chat.runExpiryId) await ctx.scheduler.cancel(chat.runExpiryId);
  const run = { runStartedAt: undefined, runOrder: undefined, runExpiryId: undefined };
  await ctx.db.patch("aiChats", chat._id, { ...run, error });
}

async function stopRun(ctx: MutationCtx, chat: Doc<"aiChats">, error?: AiError) {
  if (chat.runStartedAt === undefined) return;
  if (chat.runOrder !== undefined) {
    await abortStream(ctx, components.agent, { threadId: chat.threadId, order: chat.runOrder, reason: "Stopped" });
  }
  await clearRun(ctx, chat, error);
}

/** Ends a run whose answer died without saying so. What was held for its cost stays charged. */
export const expireRun = internalMutation({
  args: { threadId: v.string(), runStartedAt: v.number() },
  handler: async (ctx, { threadId, runStartedAt }) => {
    const chat = await ctx.db
      .query("aiChats")
      .withIndex("by_thread", (q) => q.eq("threadId", threadId))
      .unique();
    if (chat?.runStartedAt !== runStartedAt) return;
    // This is the job that would be cancelled, and a job can't cancel itself.
    await stopRun(ctx, { ...chat, runExpiryId: undefined }, "failed");
  },
});

export const deleteChat = mutation({
  args: { threadId: v.string() },
  handler: async (ctx, { threadId }) => {
    const userId = await requireUserId(ctx);
    const chat = await findChat(ctx, userId, threadId);
    if (!chat) throw new Error("Conversation not found or unauthorized");
    await stopRun(ctx, chat);
    await ctx.db.delete("aiChats", chat._id);
    await ctx.runMutation(components.agent.threads.deleteAllForThreadIdAsync, { threadId });
  },
});

// ─── THE USER'S OWN KEY ──────────────────────────────────────────────────────

/** Asks the provider whether it accepts the key. Looking up a model costs nothing. */
function checkKey(provider: AiProvider, apiKey: string): Promise<Response> {
  const model = AI_MODELS[provider];
  return provider === "anthropic"
    ? fetch(`https://api.anthropic.com/v1/models/${model}`, {
        headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      })
    : fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}`, {
        headers: { "x-goog-api-key": apiKey },
      });
}

export const saveKey = action({
  args: { provider: aiProvider, apiKey: v.string() },
  handler: async (ctx, args): Promise<null> => {
    const userId = await ctx.runQuery(internal.ai.activeUserId);
    if (!userId) throw new Error("Not authenticated");
    const { keySecret } = aiSettings();
    if (!keySecret) throw new ConvexError("AI_KEYS_UNAVAILABLE");
    const apiKey = args.apiKey.trim();
    // Header values must be plain characters, so anything else can't be a key.
    if (!/^[\x21-\x7e]{20,500}$/.test(apiKey)) throw new ConvexError("AI_KEY_INVALID");

    const response = await checkKey(args.provider, apiKey);
    if (!response.ok) {
      const rejected = response.status >= 400 && response.status < 500 && response.status !== 429;
      throw new ConvexError(rejected ? "AI_KEY_INVALID" : "AI_PROVIDER_UNREACHABLE");
    }
    const encrypted = await encryptKey(keySecret, userId, args.provider, apiKey);
    await ctx.runMutation(internal.ai.storeKey, {
      userId,
      provider: args.provider,
      last4: apiKey.slice(-4),
      ...encrypted,
    });
    return null;
  },
});

export const removeKey = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const saved = await findKey(ctx, userId);
    if (saved) await ctx.db.delete("aiKeys", saved._id);
  },
});

export const activeUserId = internalQuery({
  args: {},
  handler: async (ctx) => (await getActiveIdentity(ctx))?.subject ?? null,
});

export const storeKey = internalMutation({
  args: {
    userId: v.string(),
    provider: aiProvider,
    last4: v.string(),
    ciphertext: v.bytes(),
    iv: v.bytes(),
  },
  handler: async (ctx, args) => {
    // The account may have been closed while the provider checked the key.
    if ((await getActiveIdentity(ctx))?.subject !== args.userId) throw new Error("Not authenticated");
    const saved = await findKey(ctx, args.userId);
    const key = { ...args, createdAt: Date.now() };
    if (saved) await ctx.db.replace("aiKeys", saved._id, key);
    else await ctx.db.insert("aiKeys", key);
  },
});

// ─── CALLED WHILE ANSWERING ──────────────────────────────────────────────────

/** The user's encrypted key, and whether the answer is still wanted and the account still allowed one. */
export const getRun = internalQuery({
  args: { userId: v.string(), threadId: v.string(), runStartedAt: v.number() },
  handler: async (ctx, { userId, threadId, runStartedAt }) => {
    const chat = await findChat(ctx, userId, threadId);
    const active = chat?.runStartedAt === runStartedAt && (await isActiveUser(ctx, userId));
    return { active, key: active ? await findKey(ctx, userId) : null };
  },
});

export const finishRun = internalMutation({
  args: {
    userId: v.string(),
    threadId: v.string(),
    runStartedAt: v.number(),
    error: v.optional(aiError),
    free: v.union(v.null(), v.object({ month: v.string(), costMicros: v.number(), refund: v.boolean() })),
  },
  handler: async (ctx, { userId, threadId, runStartedAt, error, free }) => {
    const chat = await findChat(ctx, userId, threadId);
    // Stopping clears the run, and the next question starts another.
    if (chat?.runStartedAt === runStartedAt) {
      await clearRun(ctx, chat, error);
    }
    if (free) await settleFreeQuestion(ctx, userId, free);
  },
});
