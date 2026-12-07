// Notes sent to a canvas that may not be open yet. Its editor picks them up.
const pending = new Map<string, string[]>();
const listeners = new Set<() => void>();

export function sendNoteToCanvas(canvasId: string, noteId: string): void {
  pending.set(canvasId, [...(pending.get(canvasId) ?? []), noteId]);
  for (const listener of listeners) listener();
}

export function takePendingNotes(canvasId: string): string[] {
  const notes = pending.get(canvasId) ?? [];
  pending.delete(canvasId);
  return notes;
}

export function onPendingNotes(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
