"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useConvex, useConvexAuth } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { PreloadedNotes } from "@/lib/notes-data";
import { useNoteSummaries } from "@/lib/use-notes-queries";

interface LoadedText {
  updatedAt: number;
  text: string;
}

interface NoteText {
  texts: ReadonlyMap<Id<"notes">, LoadedText>;
  /** True after a load fails, until one succeeds. Failed loads are tried again. */
  failed: boolean;
}

const EMPTY: ReadonlyMap<Id<"notes">, LoadedText> = new Map();
// Larger requests are cut short by the server, which answers for as many notes as fit.
const BATCH_SIZE = 200;
const RETRY_DELAY_MS = 30_000;
const NoteTextContext = createContext<NoteText>({ texts: EMPTY, failed: false });

/**
 * Loads each note's text for search once the page is up, then only for notes that change, so
 * neither the page nor an autosave carries the text of every note.
 */
export function NoteTextProvider({
  preloadedNotes,
  children,
}: {
  preloadedNotes: PreloadedNotes;
  children: ReactNode;
}) {
  const convex = useConvex();
  const { isAuthenticated } = useConvexAuth();
  const notes = useNoteSummaries(preloadedNotes);
  const [texts, setTexts] = useState(EMPTY);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const outdated = useMemo(
    () => notes.filter((note) => note.searchText === undefined && texts.get(note._id)?.updatedAt !== note.updatedAt),
    [notes, texts],
  );

  // Loads one batch. Storing it updates `outdated`, which starts the next.
  useEffect(() => {
    if (!isAuthenticated || outdated.length === 0) return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    function retryLater() {
      if (cancelled) return;
      setFailed(true);
      retry = setTimeout(() => setAttempt((current) => current + 1), RETRY_DELAY_MS);
    }
    const batch = outdated.slice(0, BATCH_SIZE);
    convex
      .query(api.notes.getSearchText, { ids: batch.map((note) => note._id) })
      .then((results) => {
        if (cancelled) return;
        // The server answers for at least one note unless the session isn't active.
        if (results.length === 0) return retryLater();
        setFailed(false);
        setTexts((current) => {
          const next = new Map(current);
          results.forEach(({ id, text }, index) => next.set(id, { updatedAt: batch[index].updatedAt, text }));
          return next;
        });
      })
      .catch((error: unknown) => {
        console.error("Failed to load note text for search:", error);
        retryLater();
      });
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, [convex, isAuthenticated, outdated, attempt]);

  const value = useMemo(() => ({ texts, failed }), [texts, failed]);
  return <NoteTextContext value={value}>{children}</NoteTextContext>;
}

export function useNoteText() {
  return useContext(NoteTextContext);
}

/** Note summaries with their full text, or the preview until the text has loaded. */
export function useSearchableNotes(preloadedNotes: PreloadedNotes) {
  const notes = useNoteSummaries(preloadedNotes);
  const { texts } = useNoteText();
  return useMemo(
    () =>
      notes.map((note) => {
        const text = note.searchText ?? texts.get(note._id)?.text;
        return { ...note, searchText: text ?? note.preview, hasText: text !== undefined };
      }),
    [notes, texts],
  );
}
