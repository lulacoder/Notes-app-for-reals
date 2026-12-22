import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { account, setup } from "./convex";

type Client = Awaited<ReturnType<typeof account>>["client"];

// The older query reads the notes themselves, so it says what the summaries must contain.
async function expectPreviewsMatchNotes(client: Client) {
  const notes = await client.query(api.notes.listNoteSummaries);
  const previews = await client.query(api.notes.listNotePreviews);
  expect(previews).toEqual(notes.map((note) => ({ ...note, searchText: undefined })));
  return previews;
}

async function addLegacyNotes(t: ReturnType<typeof setup>, userId: string, count: number) {
  return t.run(async (ctx) => {
    const ids: Id<"notes">[] = [];
    for (let i = 0; i < count; i++)
      ids.push(
        await ctx.db.insert("notes", {
          title: `Legacy ${i}`,
          content: `<p>Text ${i}</p>`,
          userId,
          createdAt: i,
          updatedAt: i,
          // Some older notes have no flag at all.
          ...(i % 3 === 0 ? { isDeleted: true, deletedAt: i } : {}),
        }),
      );
    return ids;
  });
}

function readBackfill(t: ReturnType<typeof setup>) {
  return t.run((ctx) => ctx.db.query("noteSummaryBackfills").collect());
}

describe("note previews", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("matches the notes after every kind of write", async () => {
    const t = setup();
    const owner = (await account(t, "user")).client;
    const image = '<img src="https://example.com/a.png">';
    const first = await owner.mutation(api.notes.createNote, { title: "First", content: `<p>One</p>${image}` });
    vi.advanceTimersByTime(1000);
    const second = await owner.mutation(api.notes.createNote, { title: "Second" });
    expect((await expectPreviewsMatchNotes(owner)).map((note) => note._id)).toEqual([second, first]);

    vi.advanceTimersByTime(1000);
    await owner.mutation(api.notes.updateNote, {
      id: first,
      title: "Renamed",
      content: `<p>${"Long ".repeat(100)}</p>`,
      saveVersion: true,
    });
    const [edited] = await expectPreviewsMatchNotes(owner);
    expect(edited).toMatchObject({ _id: first, title: "Renamed", thumbnail: null });
    expect(edited.preview).toHaveLength(150);
    expect(edited).not.toHaveProperty("searchText");

    await owner.mutation(api.notes.togglePin, { id: second });
    expect((await expectPreviewsMatchNotes(owner))[0]._id).toBe(second);

    const tagId = await owner.mutation(api.tags.createTag, { name: "Work", color: "bg-blue-500" });
    await owner.mutation(api.notes.updateNoteTags, { id: first, tagIds: [tagId] });
    expect((await expectPreviewsMatchNotes(owner))[1].tagIds).toEqual([tagId]);
    await owner.mutation(api.tags.deleteTag, { id: tagId });
    expect((await expectPreviewsMatchNotes(owner))[1].tagIds).toEqual([]);

    const [version] = await owner.query(api.versions.listVersions, { noteId: first });
    const current = await owner.query(api.notes.getNote, { id: first });
    await owner.mutation(api.versions.restoreVersion, {
      noteId: first,
      versionId: version._id,
      expected: { title: current!.title, content: current!.content },
    });
    expect((await expectPreviewsMatchNotes(owner))[1]).toMatchObject({
      title: "First",
      thumbnail: "https://example.com/a.png",
    });

    await owner.mutation(api.notes.softDeleteNote, { id: first });
    expect(await expectPreviewsMatchNotes(owner)).toHaveLength(1);
    await owner.mutation(api.notes.restoreNote, { id: first });
    expect(await expectPreviewsMatchNotes(owner)).toHaveLength(2);
    await owner.mutation(api.notes.deleteNote, { id: second });
    await owner.mutation(api.notes.softDeleteNote, { id: first });
    await owner.mutation(api.notes.emptyTrash, { all: true });
    expect(await expectPreviewsMatchNotes(owner)).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query("noteSummaries").collect())).toEqual([]);
  });

  it("lists existing notes before, during, and after they are summarized", async () => {
    const t = setup();
    const { user, client: owner } = await account(t, "user");
    const ids = await addLegacyNotes(t, user._id, 130);
    expect(await expectPreviewsMatchNotes(owner)).toHaveLength(86);
    expect(await readBackfill(t)).toEqual([]);

    // The account's first write starts the backfill. A note past the first page is edited meanwhile.
    await owner.mutation(api.notes.updateNote, { id: ids[1], title: "Edited" });
    expect(await readBackfill(t)).toMatchObject([{ isDone: false }]);
    await expectPreviewsMatchNotes(owner);
    await owner.mutation(api.notes.updateNote, { id: ids[121], title: "Also edited" });
    await owner.mutation(api.notes.softDeleteNote, { id: ids[125] });
    await expectPreviewsMatchNotes(owner);

    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await readBackfill(t)).toMatchObject([{ isDone: true, cursor: null }]);
    expect(await expectPreviewsMatchNotes(owner)).toHaveLength(85);
    expect(await t.run((ctx) => ctx.db.query("noteSummaries").collect())).toHaveLength(85);
  });

  it("can summarize every account without waiting for a write", async () => {
    const t = setup();
    const accounts = [await account(t, "user"), await account(t, "user"), await account(t, "user")];
    await addLegacyNotes(t, accounts[0].user._id, 5);
    await addLegacyNotes(t, accounts[1].user._id, 130);
    for (let run = 0; run < 2; run++) {
      await t.mutation(internal.noteSummaries.backfillAllAccounts, {});
      await t.finishAllScheduledFunctions(vi.runAllTimers);
      // The account without notes needs nothing.
      const backfills = await readBackfill(t);
      expect(backfills).toHaveLength(2);
      expect(backfills.every((backfill) => backfill.isDone)).toBe(true);
      expect(await expectPreviewsMatchNotes(accounts[0].client)).toHaveLength(3);
      expect(await expectPreviewsMatchNotes(accounts[1].client)).toHaveLength(86);
      expect(await t.run((ctx) => ctx.db.query("noteSummaries").collect())).toHaveLength(89);
    }
  });

  it("finishes small accounts in their first write", async () => {
    const t = setup();
    const { user, client: owner } = await account(t, "user");
    const [, id] = await addLegacyNotes(t, user._id, 5);
    await owner.mutation(api.notes.togglePin, { id });
    expect(await readBackfill(t)).toMatchObject([{ isDone: true }]);
    expect(await expectPreviewsMatchNotes(owner)).toHaveLength(3);
  });

  it("keeps previews and search text private", async () => {
    const t = setup();
    const { client: owner } = await account(t, "user");
    const other = (await account(t, "user")).client;
    const mine = await owner.mutation(api.notes.createNote, { title: "Mine", content: "<p>Mine &nbsp; only</p>" });
    const theirs = await other.mutation(api.notes.createNote, { title: "Theirs", content: "<p>Secret</p>" });
    const trashed = await owner.mutation(api.notes.createNote, { content: "<p>Trashed</p>" });
    await owner.mutation(api.notes.softDeleteNote, { id: trashed });

    expect((await owner.query(api.notes.listNotePreviews)).map((note) => note._id)).toEqual([mine]);
    expect(await owner.query(api.notes.getSearchText, { ids: [theirs, mine, trashed] })).toEqual([
      { id: theirs, text: "" },
      { id: mine, text: "Mine only" },
      { id: trashed, text: "" },
    ]);
    expect(await t.query(api.notes.listNotePreviews)).toEqual([]);
    expect(await t.query(api.notes.getSearchText, { ids: [mine] })).toEqual([]);
    const banned = (await account(t, "user", true)).client;
    expect(await banned.query(api.notes.listNotePreviews)).toEqual([]);
    expect(await banned.query(api.notes.getSearchText, { ids: [mine] })).toEqual([]);
  });

  it("answers for as many notes as fit in one search text batch", async () => {
    const t = setup();
    const { user, client: owner } = await account(t, "user");
    const ids = await t.run(async (ctx) => {
      const inserted: Id<"notes">[] = [];
      for (let i = 0; i < 5; i++)
        inserted.push(
          await ctx.db.insert("notes", {
            title: "Big",
            content: "a".repeat(800_000),
            userId: user._id,
            createdAt: i,
            updatedAt: i,
          }),
        );
      return inserted;
    });
    const batch = await owner.query(api.notes.getSearchText, { ids });
    expect(batch.map(({ id }) => id)).toEqual(ids.slice(0, 3));

    // The size of another account's notes must not show in how many answers come back.
    const other = (await account(t, "user")).client;
    const theirs = await other.query(api.notes.getSearchText, { ids: [...ids, ...ids] });
    expect(theirs).toEqual(ids.map((id) => ({ id, text: "" })));
  });

  it("removes an account's summaries with the account", async () => {
    const t = setup();
    const admin = (await account(t, "admin")).client;
    const target = await account(t, "user");
    await target.client.mutation(api.notes.createNote, { title: "Private" });
    await admin.mutation(api.admin.deleteUser, { userId: target.user._id });
    expect(await t.run((ctx) => ctx.db.query("noteSummaries").collect())).toEqual([]);
    expect(await readBackfill(t)).toEqual([]);
  });

  it("lists versions without their text", async () => {
    const t = setup();
    const owner = (await account(t, "user")).client;
    const noteId = await owner.mutation(api.notes.createNote, {});
    await owner.mutation(api.versions.createVersion, { noteId, title: "Draft", content: "<p>Long text</p>" });
    const [version] = await owner.query(api.versions.listVersions, { noteId });
    expect(Object.keys(version).sort()).toEqual(["_id", "createdAt", "title"]);
    expect(await owner.query(api.versions.getVersion, { id: version._id })).toMatchObject({
      content: "<p>Long text</p>",
    });
  });
});
