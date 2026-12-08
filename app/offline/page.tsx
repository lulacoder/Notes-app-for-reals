"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CloudOff, FileText } from "lucide-react";
import { RichTextEditor, type RichTextEditorRef } from "@/components/editor/RichTextEditor";
import { TitleTextarea } from "@/components/editor/TitleTextarea";
import { Brand } from "@/components/marketing/Brand";
import type { Id } from "@/convex/_generated/dataModel";
import {
  noteText,
  offlineLibrary,
  offlineOwner,
  readCachedNote,
  writeDraft,
  type NoteText,
} from "@/lib/offline-notes";
import { getRelativeTime } from "@/lib/relative-time";
import { cn } from "@/lib/utils";

interface OpenNote {
  id: Id<"notes">;
  key: string;
  base: NoteText;
  text: NoteText;
}

export default function OfflinePage() {
  const [library, setLibrary] = useState<Awaited<ReturnType<typeof offlineLibrary>>>();
  const [open, setOpen] = useState<OpenNote>();
  const [message, setMessage] = useState("Loading notes…");
  const [owner, setOwner] = useState<string | null>(null);
  const pending = useRef(Promise.resolve());
  const writeFailed = useRef(false);
  const opened = useRef<OpenNote | undefined>(undefined);
  const editor = useRef<RichTextEditorRef>(null);

  useEffect(() => {
    let alive = true;
    const account = offlineOwner();
    const requested = new URLSearchParams(location.search).get("note");
    async function load() {
      if (!account) {
        setMessage("Sign in online to make notes available on this device.");
        return;
      }
      const items = await offlineLibrary(account);
      if (!alive || offlineOwner() !== account) return;
      setOwner(account);
      setLibrary(items);
      const id = items.titles.find((note) => note._id === requested)?._id;
      if (!id) {
        setMessage(requested ? "This note is unavailable offline." : "");
        return;
      }
      const cached = await readCachedNote(account, id);
      const drafts = items.drafts
        .filter((d) => d.id === id)
        .sort((a, b) => b.updated - a.updated);
      const draft = drafts[0];
      if (!alive) return;
      if (!cached && !draft) {
        setMessage("Open this note online once to read it offline.");
        return;
      }
      const base = draft?.base ?? noteText(cached!);
      const note = { id, key: draft?.key ?? crypto.randomUUID(), base, text: draft?.text ?? base };
      async function edit(lockGranted: boolean) {
        if (!alive) return;
        if (!lockGranted) {
          setMessage("This draft is open in another tab.");
          return;
        }
        opened.current = note;
        setOpen(note);
        setMessage(draft ? "Saved on this device" : "Available offline");
        await untilClosed;
      }
      if (navigator.locks)
        await navigator.locks.request(note.key, { ifAvailable: true }, (lock) => edit(!!lock));
      else await edit(true);
    }
    let release: (() => void) | undefined;
    const untilClosed = new Promise<void>((resolve) => {
      release = resolve;
    });
    void load().catch(() => {
      if (alive) setMessage("Could not read notes on this device.");
    });

    let probing = false;
    async function reconnect() {
      if (!navigator.onLine || probing || writeFailed.current) return;
      probing = true;
      try {
        const response = await fetch("/manifest.json", { cache: "no-store" });
        if (!response.ok || !(await response.json()).start_url) return;
        let writing;
        do {
          writing = pending.current;
          await writing;
        } while (writing !== pending.current);
        if (alive && !writeFailed.current)
          location.replace(requested ? `/notes/${encodeURIComponent(requested)}` : "/notes");
      } catch {
        /* Stay in the offline editor until the site is reachable. */
      } finally {
        probing = false;
      }
    }
    function accountChanged() {
      if (offlineOwner() !== account) location.reload();
    }
    window.addEventListener("storage", accountChanged);
    window.addEventListener("pageshow", accountChanged);
    window.addEventListener("online", reconnect);
    const interval = setInterval(reconnect, 10000);
    void reconnect();
    return () => {
      alive = false;
      release?.();
      clearInterval(interval);
      window.removeEventListener("online", reconnect);
      window.removeEventListener("storage", accountChanged);
      window.removeEventListener("pageshow", accountChanged);
    };
  }, []);

  function change(fields: Partial<NoteText>) {
    const current = opened.current;
    if (!owner || !current || offlineOwner() !== owner) return;
    const text = { ...current.text, ...fields };
    const next = { ...current, text };
    opened.current = next;
    setOpen(next);
    setMessage("Saving on this device…");
    pending.current = writeDraft(current.key, owner, current.id, current.base, {
      ...text,
      title: text.title || "Untitled",
    })
      .then(() => {
        if (opened.current !== next) return;
        writeFailed.current = false;
        setMessage("Saved on this device");
      })
      .catch(() => {
        if (opened.current !== next) return;
        writeFailed.current = true;
        setMessage("Device storage failed. Copy your writing before closing.");
      });
  }
  const draftsByNote = new Map(
    library?.drafts.toSorted((a, b) => a.updated - b.updated).map((draft) => [draft.id, draft]),
  );
  const storageFailed = message.startsWith("Device storage failed");
  return (
    <main className="mx-auto flex h-dvh max-w-4xl flex-col bg-background px-4 text-foreground">
      <header className="flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border/40">
        <div className="flex min-w-0 items-center gap-3">
          {open && (
            <a
              href="/offline"
              aria-label="All offline notes"
              className="-ml-3 grid size-10 place-items-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <ArrowLeft className="size-4" />
            </a>
          )}
          <Brand />
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
          <CloudOff className="size-3.5" />
          Offline
        </span>
      </header>
      {open ? (
        // Phones scroll the title away with the note. Larger screens keep it in place.
        <div className="-mx-4 min-h-0 flex-1 overflow-y-auto md:mx-0 md:flex md:flex-col md:overflow-hidden">
          <div className="space-y-1 px-4 pt-3 pb-2 sm:px-6 md:flex md:items-start md:gap-3 md:space-y-0 md:px-0 md:pt-4 md:pb-0">
            <TitleTextarea
              aria-label="Note title"
              placeholder="Untitled"
              className="min-w-0 border-none text-2xl leading-tight font-bold tracking-tight outline-none placeholder:text-muted-foreground/50 md:flex-1"
              value={open.text.title}
              onValueChange={(title) => change({ title })}
              onEnter={() => editor.current?.focus()}
            />
            <p
              role="status"
              className={cn(
                "text-xs md:mt-2 md:max-w-60 md:shrink-0",
                storageFailed ? "text-destructive" : "text-muted-foreground",
              )}
            >
              {message}
            </p>
          </div>
          <div className="md:min-h-0 md:flex-1 md:py-3">
            <RichTextEditor
              ref={editor}
              content={open.text.content}
              onChange={(content) => change({ content })}
            />
          </div>
        </div>
      ) : (
        <section className="min-h-0 flex-1 overflow-auto py-4">
          <h1 className="px-2 text-sm font-medium text-muted-foreground">Notes on this device</h1>
          {message && (
            <p role="status" className="px-2 pt-2 text-sm text-muted-foreground">
              {message}
            </p>
          )}
          {library && !library.titles.length && (
            <p className="px-2 pt-2 text-sm text-muted-foreground">No notes saved on this device yet.</p>
          )}
          <ul className="mt-2 space-y-0.5">
            {library?.titles.map((note) => {
              const draft = draftsByNote.get(note._id);
              const title = draft?.text.title || note.title || "Untitled";
              const readable = library.available.has(note._id) || !!draft;
              return (
                <li key={note._id}>
                  {readable ? (
                    <a
                      className="flex flex-col justify-between gap-x-3 rounded-md px-2 py-2.5 hover:bg-accent sm:flex-row sm:items-center"
                      href={`/offline?note=${note._id}`}
                    >
                      <span className="flex min-w-0 items-start gap-2 font-medium">
                        <FileText className="mt-1 size-4 shrink-0 text-muted-foreground" />
                        <span className="line-clamp-2 wrap-anywhere">{title}</span>
                      </span>
                      {draft && (
                        <span className="shrink-0 text-xs text-muted-foreground max-sm:pl-6">
                          Edited offline {getRelativeTime(draft.updated)}
                        </span>
                      )}
                    </a>
                  ) : (
                    <div
                      className="flex flex-col justify-between gap-x-3 px-2 py-2.5 text-muted-foreground sm:flex-row sm:items-center"
                      title="Open this note online once to read it offline"
                    >
                      <span className="flex min-w-0 items-start gap-2">
                        <FileText className="mt-1 size-4 shrink-0" />
                        <span className="line-clamp-2 wrap-anywhere">{title}</span>
                      </span>
                      <span className="shrink-0 text-xs max-sm:pl-6">Needs connection</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </main>
  );
}
