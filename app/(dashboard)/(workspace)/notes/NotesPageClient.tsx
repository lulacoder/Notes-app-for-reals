"use client";

import dynamic from "next/dynamic";
import { usePreloadedAuthQuery } from "@convex-dev/better-auth/nextjs/client";
import type { Doc } from "@/convex/_generated/dataModel";
import { useNotesData } from "@/providers/notes-provider";
import { useNotesViewMode } from "@/lib/use-notes-view-mode";
import { useNoteSummaries } from "@/lib/use-notes-queries";
import { useCreateNote } from "@/lib/use-create-note";
import { NotesEmptyState } from "@/components/NotesEmptyState";

const NoteEditor = dynamic(() => import("@/components/NoteEditor").then((module) => module.NoteEditor));
const NotesGrid = dynamic(() => import("@/components/NotesGrid").then((module) => module.NotesGrid));
const EMPTY: never[] = [];

interface NotesPageClientProps {
  initialNote: Doc<"notes"> | null;
}

export function NotesPageClient({ initialNote }: NotesPageClientProps) {
  const { preloadedNotes, preloadedTags, preloadedCanvases } = useNotesData();
  const [viewMode] = useNotesViewMode();
  const { createNote, creating } = useCreateNote();
  const notes = useNoteSummaries(preloadedNotes);
  const canvases = usePreloadedAuthQuery(preloadedCanvases) ?? EMPTY;
  const tags = usePreloadedAuthQuery(preloadedTags) ?? EMPTY;
  const selectedNoteId = notes[0]?._id ?? null;

  if (viewMode === "grid") {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto bg-background px-4 pt-4 pb-[calc(7rem+env(safe-area-inset-bottom,0px))] md:p-6">
        <NotesGrid
          notes={notes}
          canvases={canvases}
          tags={tags}
          selectedNoteId={selectedNoteId}
          onCreateNote={() => void createNote()}
          creating={creating}
        />
      </div>
    );
  }

  if (!selectedNoteId) {
    return <NotesEmptyState onCreateNote={() => void createNote()} creating={creating} />;
  }

  return (
    <NoteEditor
      key={selectedNoteId}
      noteId={selectedNoteId}
      initialNote={initialNote?._id === selectedNoteId ? initialNote : undefined}
    />
  );
}
