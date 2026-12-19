"use client";

import { useEffect, useRef, useState } from "react";
import { Map as MapIcon, Maximize, Minus, Plus } from "lucide-react";

import { fitBounds, shapeBounds, toScreen, toWorld, type Viewport } from "@/lib/canvas/geometry";
import type { Shape } from "@/lib/canvas/model";
import { canvasTheme, inkColor } from "@/lib/canvas/render";
import { stickyColor } from "@/lib/canvas/text";
import type { CanvasEngine } from "@/lib/canvas/engine";
import { useCanvas } from "@/lib/canvas/use-canvas";
import { cn } from "@/lib/utils";
import { SURFACE, ToolButton } from "./CanvasControls";

const WIDTH = 176;
const HEIGHT = 116;

export function CanvasNavigator({ engine, dark }: { engine: CanvasEngine; dark: boolean }) {
  const zoom = useCanvas(engine, (snapshot) => snapshot.zoom);
  const lost = useCanvas(engine, (snapshot) => snapshot.lost);
  const empty = useCanvas(engine, (snapshot) => snapshot.shapes.length === 0);
  const [mapOpen, setMapOpen] = useState(true);

  return (
    <>
      {lost && (
        <button
          type="button"
          onClick={engine.fitContent}
          className={cn(
            SURFACE,
            "absolute bottom-20 left-1/2 z-10 -translate-x-1/2 rounded-full px-4 py-2 text-sm font-medium transition-colors hover:bg-accent animate-in fade-in duration-200 motion-reduce:animate-none",
          )}
        >
          Back to your work
        </button>
      )}
      <div className="absolute bottom-20 right-3 z-10 hidden flex-col items-end gap-2 @md:flex @4xl:bottom-4">
        {mapOpen && !empty && <Minimap engine={engine} dark={dark} />}
        <div role="toolbar" aria-label="Canvas view" className={cn(SURFACE, "flex items-center rounded-xl p-1")}>
          <ToolButton
            label="Zoom out"
            shortcut="canvas.zoom.out"
            className="hidden size-8 rounded-lg @4xl:grid"
            onClick={() => engine.zoomBy(0.8)}
          >
            <Minus size={15} />
          </ToolButton>
          <ToolButton
            label="Zoom to 100%"
            shortcut="canvas.zoom.reset"
            className="h-8 w-12 rounded-lg text-xs font-medium tabular-nums"
            onClick={() => engine.zoomTo(1)}
          >
            {zoom}%
          </ToolButton>
          <ToolButton
            label="Zoom in"
            shortcut="canvas.zoom.in"
            className="hidden size-8 rounded-lg @4xl:grid"
            onClick={() => engine.zoomBy(1.25)}
          >
            <Plus size={15} />
          </ToolButton>
          <ToolButton
            label="Fit all content to screen"
            shortcut="canvas.zoom.fitAll"
            tip="none"
            className="size-8 rounded-lg"
            onClick={engine.fitContent}
          >
            <Maximize size={15} />
          </ToolButton>
          <ToolButton
            label="Map"
            tip="none"
            aria-pressed={mapOpen}
            className={cn("hidden size-8 rounded-lg @4xl:grid", mapOpen && "bg-accent")}
            onClick={() => setMapOpen(!mapOpen)}
          >
            <MapIcon size={15} />
          </ToolButton>
        </div>
      </div>
    </>
  );
}

function Minimap({ engine, dark }: { engine: CanvasEngine; dark: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const map = useRef<Viewport>({ x: 0, y: 0, zoom: 1 });

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    ctx.canvas.width = WIDTH * dpr;
    ctx.canvas.height = HEIGHT * dpr;
    // The objects are painted once, then reused while the view moves over them.
    const objects = document.createElement("canvas");
    objects.width = ctx.canvas.width;
    objects.height = ctx.canvas.height;
    const layer = objects.getContext("2d");
    let painted: Shape[] | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;

    function paintObjects() {
      if (!layer) return;
      painted = engine.getDisplayed();
      map.current = fitBounds(engine.getContent(), WIDTH, HEIGHT, 14, 0.3);
      const { x, y, zoom } = map.current;
      layer.setTransform(dpr, 0, 0, dpr, 0, 0);
      layer.clearRect(0, 0, WIDTH, HEIGHT);
      for (const shape of painted) {
        if (shape.type === "connector" || shape.type === "unknown") continue;
        const b = shapeBounds(shape);
        layer.fillStyle =
          shape.type === "sticky"
            ? stickyColor(shape.colorIndex).bg
            : shape.type === "mindmapNode" && shape.isRoot
              ? canvasTheme(false).accent
              : shape.type === "noteEmbed" || shape.type === "mindmapNode"
                ? canvasTheme(dark).border
                : inkColor(shape.stroke, dark);
        layer.globalAlpha =
          shape.type === "sticky" || shape.type === "noteEmbed" || shape.type === "mindmapNode" ? 1 : 0.28;
        layer.fillRect(b.x * zoom + x, b.y * zoom + y, Math.max(1, b.width * zoom), Math.max(1, b.height * zoom));
      }
    }

    function paint() {
      if (!ctx) return;
      if (!painted) paintObjects();
      else if (painted !== engine.getDisplayed() && timer === null)
        timer = setTimeout(() => {
          timer = null;
          paintObjects();
          paint();
        }, 120);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.drawImage(objects, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const area = engine.getVisibleArea();
      const start = toScreen(area, map.current);
      const end = toScreen({ x: area.x + area.width, y: area.y + area.height }, map.current);
      const left = Math.max(1, Math.min(WIDTH - 5, start.x));
      const top = Math.max(1, Math.min(HEIGHT - 5, start.y));
      ctx.strokeStyle = canvasTheme(dark).accent;
      ctx.fillStyle = canvasTheme(dark).accentSoft;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(
        left,
        top,
        Math.max(4, Math.min(WIDTH - 1, end.x) - left),
        Math.max(4, Math.min(HEIGHT - 1, end.y) - top),
        3,
      );
      ctx.fill();
      ctx.stroke();
    }

    paint();
    const stop = engine.onFrame(paint);
    return () => {
      stop();
      if (timer !== null) clearTimeout(timer);
    };
  }, [engine, dark]);

  function jump(event: React.PointerEvent<HTMLCanvasElement>, smooth: boolean) {
    const rect = event.currentTarget.getBoundingClientRect();
    const world = toWorld({ x: event.clientX - rect.left, y: event.clientY - rect.top }, map.current);
    if (!smooth) return engine.centerOn(world);
    const { zoom } = engine.getView();
    const { width, height } = engine.getSize();
    engine.flyTo({ zoom, x: width / 2 - world.x * zoom, y: height / 2 - world.y * zoom }, 260);
  }

  return (
    <canvas
      ref={canvas}
      aria-hidden="true"
      className={cn(SURFACE, "hidden cursor-pointer touch-none rounded-xl @4xl:block")}
      style={{ width: WIDTH, height: HEIGHT }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        jump(event, true);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) jump(event, false);
      }}
    />
  );
}
