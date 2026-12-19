"use client";

import { useEffect, useRef, useState } from "react";

import { useTheme } from "next-themes";
import { useConvexAuth, useQuery } from "convex/react";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { fitScene } from "@/lib/canvas/geometry";
import { readShapes, type Shape } from "@/lib/canvas/model";
import { renderScene } from "@/lib/canvas/render";
import { cn } from "@/lib/utils";

const CACHE_LIMIT = 80;

// Thumbnails already seen in this session, so returning to the list is immediate.
const cache = new Map<Id<"canvases">, { updatedAt: number; shapes: Shape[] }>();

interface CanvasPreviewProps {
  canvasId: Id<"canvases">;
  updatedAt: number;
  className?: string;
}

export function CanvasPreview({ canvasId, updatedAt, className }: CanvasPreviewProps) {
  const container = useRef<HTMLDivElement>(null);
  const element = useRef<HTMLCanvasElement>(null);
  const [seen, setSeen] = useState(false);
  const { resolvedTheme } = useTheme();
  const { isAuthenticated } = useConvexAuth();

  // Only fetch what scrolls into view.
  useEffect(() => {
    const host = container.current;
    if (!host || seen) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
      },
      { rootMargin: "200px" },
    );
    observer.observe(host);
    return () => observer.disconnect();
  }, [seen]);

  const [loaded, setLoaded] = useState(() => cache.get(canvasId) ?? null);
  const stale = loaded?.updatedAt !== updatedAt;
  const canvas = useQuery(api.canvases.getCanvas, seen && isAuthenticated && stale ? { id: canvasId } : "skip");

  useEffect(() => {
    if (!canvas) return;
    const next = { updatedAt: canvas.updatedAt, shapes: readShapes(canvas.content) };
    cache.delete(canvasId);
    cache.set(canvasId, next);
    const oldest = cache.keys().next().value;
    if (cache.size > CACHE_LIMIT && oldest) cache.delete(oldest);
    queueMicrotask(() => setLoaded(next));
  }, [canvas, canvasId]);

  useEffect(() => {
    const host = container.current;
    const target = element.current;
    if (!host || !target || !loaded || !seen) return;
    const { shapes } = loaded;
    let frame = 0;
    function paint() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!host || !target) return;
        const width = host.clientWidth;
        const height = host.clientHeight;
        if (!width || !height) return;
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        target.width = Math.round(width * dpr);
        target.height = Math.round(height * dpr);
        const ctx = target.getContext("2d");
        if (ctx)
          renderScene(ctx, shapes, {
            width,
            height,
            dpr,
            dark: resolvedTheme === "dark",
            view: fitScene(shapes, width, height, 20),
            grid: shapes.length === 0,
          });
      });
    }
    const observer = new ResizeObserver(paint);
    observer.observe(host);
    paint();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [loaded, seen, resolvedTheme]);

  return (
    <div ref={container} className={className}>
      <canvas
        ref={element}
        aria-hidden="true"
        className={cn(
          "size-full transition-opacity duration-300 motion-reduce:transition-none",
          loaded ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}
