"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useConvexAuth, useMutation } from "convex/react";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useAutosave } from "@/lib/use-autosave";
import { useToast } from "@/components/ui/toast-notification";
import { readShapes, serializeShapes, type Shape } from "./model";
import { reconnect } from "./geometry";
import type { CanvasEngine } from "./engine";
import { useCanvas } from "./use-canvas";

const DRAFT_DELAY = 300;

interface Draft {
  base: string;
  content: string;
}

function readDraft(key: string): Draft | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (
      value &&
      typeof value === "object" &&
      "content" in value &&
      typeof value.content === "string" &&
      "base" in value &&
      typeof value.base === "string"
    )
      return { base: value.base, content: value.content };
  } catch (cause) {
    console.error("Could not access canvas draft storage:", cause);
  }
  return null;
}

function writeDraft(key: string, draft: Draft | null) {
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft));
    else sessionStorage.removeItem(key);
  } catch (cause) {
    console.error("Could not access canvas draft storage:", cause);
  }
}

// Save the canvas, keep unsaved work in this tab, and follow changes made elsewhere.
export function useCanvasDocument(engine: CanvasEngine, canvasId: Id<"canvases">, savedContent: string) {
  const storageKey = `noteworthy:canvas-draft:${canvasId}`;
  const [baseline] = useState(() => serializeShapes(readShapes(savedContent)));
  const lastSaved = useRef(baseline);
  const lastSubmitted = useRef(baseline);
  const seen = useRef(savedContent);
  const [remote, setRemote] = useState<Shape[] | null>(null);
  const remoteRef = useRef<Shape[] | null>(null);
  const [recovered, setRecovered] = useState<Shape[] | null>(null);
  const [loadingSaved, setLoadingSaved] = useState(false);
  const loadingSavedRef = useRef(false);
  const draftTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shapes = useCanvas(engine, (snapshot) => snapshot.shapes);
  const busy = useCanvas(engine, (snapshot) => snapshot.busy);
  const { isAuthenticated } = useConvexAuth();
  const update = useMutation(api.canvases.updateCanvas);
  const { error: showError } = useToast();

  const currentContent = useCallback(() => serializeShapes(reconnect(engine.getShapes())), [engine]);

  // Runs before the effect that writes drafts, so a recovered one is never overwritten.
  useEffect(() => {
    const draft = readDraft(storageKey);
    // Returning to a canvas that was only hidden, it already has these edits.
    if (!draft || draft.content === lastSaved.current || draft.content === currentContent()) return;
    const draftShapes = readShapes(draft.content);
    engine.reset(draftShapes);
    if (draft.base !== lastSaved.current) {
      // Keep the draft tied to the version it started from, so reloading asks again.
      const newer = readShapes(lastSaved.current);
      lastSaved.current = draft.base;
      remoteRef.current = newer;
      queueMicrotask(() => setRemote(newer));
    }
    queueMicrotask(() => setRecovered(draftShapes));
  }, [engine, storageKey, currentContent]);

  const save = useCallback(
    async (value: Shape[]) => {
      const content = serializeShapes(reconnect(value));
      if (content === lastSaved.current) return;
      if (remoteRef.current) throw new Error("This canvas changed in another tab. Choose which version to keep.");
      lastSubmitted.current = content;
      await update({ id: canvasId, content });
      lastSaved.current = content;
      if (readDraft(storageKey)?.content === content) writeDraft(storageKey, null);
    },
    [canvasId, storageKey, update],
  );
  const autosave = useAutosave(shapes, save, isAuthenticated && remote === null);

  const storeDraft = useCallback(() => {
    if (draftTimer.current !== null) clearTimeout(draftTimer.current);
    draftTimer.current = null;
    const content = currentContent();
    writeDraft(storageKey, content === lastSaved.current ? null : { base: lastSaved.current, content });
  }, [currentContent, storageKey]);

  useEffect(() => {
    if (draftTimer.current === null) draftTimer.current = setTimeout(storeDraft, DRAFT_DELAY);
  }, [shapes, storeDraft]);

  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      storeDraft();
      if (currentContent() === lastSaved.current) return;
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", warn);
    window.addEventListener("pagehide", storeDraft);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("pagehide", storeDraft);
      storeDraft();
    };
  }, [currentContent, storeDraft]);

  useEffect(() => {
    // Only follow changes. A canvas that was hidden starts again with the version it last saw.
    if (savedContent === seen.current) return;
    const clean = currentContent() === lastSaved.current;
    // Let a drag finish first. It may turn out to conflict, and until then there is nothing to save.
    if (clean && busy) return;
    seen.current = savedContent;
    // Our own saves come back unchanged. Skip decoding them again.
    if (savedContent === lastSaved.current || savedContent === lastSubmitted.current) return;
    const incoming = readShapes(savedContent);
    const content = serializeShapes(incoming);
    if (content === lastSaved.current || content === lastSubmitted.current) return;
    if (clean && !loadingSavedRef.current) {
      lastSaved.current = content;
      lastSubmitted.current = content;
      engine.reset(incoming);
    } else {
      remoteRef.current = incoming;
      queueMicrotask(() => {
        if (remoteRef.current === incoming) setRemote(incoming);
      });
    }
  }, [savedContent, busy, currentContent, engine]);

  function keepMine() {
    if (!remote) return;
    lastSaved.current = serializeShapes(remote);
    remoteRef.current = null;
    setRemote(null);
  }

  async function loadSaved() {
    if (!remote || loadingSavedRef.current) return;
    loadingSavedRef.current = true;
    setLoadingSaved(true);
    try {
      await autosave.discardPending();
      // A request already in flight may have overwritten this version. Restore it last.
      const restored = remoteRef.current ?? remote;
      lastSubmitted.current = serializeShapes(restored);
      await update({ id: canvasId, content: lastSubmitted.current });
      // Even newer versions can arrive while waiting.
      const chosen = remoteRef.current ?? restored;
      const content = serializeShapes(chosen);
      lastSaved.current = content;
      lastSubmitted.current = content;
      remoteRef.current = null;
      engine.reset(chosen);
      setRemote(null);
      setRecovered(null);
      writeDraft(storageKey, null);
    } catch (cause) {
      console.error("Failed to load saved canvas version:", cause);
      showError("Could not load the saved version", "Your draft is still here. Try again.");
    } finally {
      loadingSavedRef.current = false;
      setLoadingSaved(false);
    }
  }

  return {
    status: autosave.status,
    retry: autosave.retry,
    conflict: remote !== null,
    // Shown until the recovered canvas is edited.
    recovered: recovered !== null && recovered === shapes,
    loadingSaved,
    keepMine,
    loadSaved,
  };
}
