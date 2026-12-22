"use client";

import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import type { Preloaded } from "convex/react";
import { api } from "@/convex/_generated/api";
import { NoteTextProvider } from "@/providers/note-text-provider";
import type { PreloadedCanvases, PreloadedNotes, PreloadedTrashCount } from "@/lib/notes-data";

interface NotesData {
  preloadedNotes: PreloadedNotes;
  preloadedCanvases: PreloadedCanvases;
  preloadedTags: Preloaded<typeof api.tags.listTags>;
  preloadedTrashCount: PreloadedTrashCount;
}

const NotesContext = createContext<NotesData | null>(null);

export function NotesProvider({ children, ...data }: NotesData & { children: ReactNode }) {
  return (
    <NotesContext value={data}>
      <NoteTextProvider preloadedNotes={data.preloadedNotes}>{children}</NoteTextProvider>
    </NotesContext>
  );
}

export function useNotesData() {
  const data = useContext(NotesContext);
  if (!data) throw new Error("NotesProvider is required");
  return data;
}
