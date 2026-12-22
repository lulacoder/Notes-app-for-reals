// Notes sent to a canvas that may not be open yet. Its editor picks them up.
const pending = new Map<string, string[]>();
const listeners = new Set<() => void>();

export function sendNoteToCanvas(canvasId: string, noteId: string): void {
  pending.set(canvasId, [...(pending.get(canvasId) ?? []), noteId]);
  for (const listener of listeners) listener();
}

/** Takes the notes that are ready to add. The others stay pending. */
export function takePendingNotes(canvasId: string, isReady: (noteId: string) => boolean) {
  const notes = pending.get(canvasId) ?? [];
  const ready = notes.filter(isReady);
  const waiting = notes.filter((id) => !ready.includes(id));
  if (waiting.length) pending.set(canvasId, waiting);
  else pending.delete(canvasId);
  return { ready, waiting };
}

export function onPendingNotes(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
