"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { useToast } from "@/components/ui/toast-notification";

/** Creates a blank note and opens it. Repeat calls are ignored until the note opens. */
export function useCreateNote(onCreated?: () => void) {
  const router = useRouter();
  const createNote = useMutation(api.notes.createNote);
  const { error } = useToast();
  const [saving, setSaving] = useState(false);
  // Only the navigation is a transition. An unfinished async one would hold up every other
  // navigation, and creating a note while disconnected waits for the connection.
  const [opening, startOpening] = useTransition();
  // Stops a second click that arrives before the first one renders.
  const savingRef = useRef(false);

  async function create() {
    if (savingRef.current || opening) return;
    savingRef.current = true;
    setSaving(true);
    try {
      const id = await createNote({});
      onCreated?.();
      startOpening(() => router.push(`/notes/${id}`, { scroll: false }));
    } catch (cause) {
      console.error("Failed to create note:", cause);
      error("Could not create note", "Please try again.");
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return { createNote: create, creating: saving || opening };
}
