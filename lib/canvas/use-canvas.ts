"use client";

import { useSyncExternalStore } from "react";

import type { CanvasEngine, CanvasSnapshot } from "./engine";

// Subscribe to one part of the canvas. The selector must return a stable value.
export function useCanvas<T>(engine: CanvasEngine, select: (snapshot: CanvasSnapshot) => T): T {
  const read = () => select(engine.getSnapshot());
  return useSyncExternalStore(engine.subscribe, read, read);
}
