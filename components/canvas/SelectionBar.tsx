"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { BringToFront, Copy, ExternalLink, GitBranch, MoreHorizontal, Pencil, SendToBack, Trash2 } from "lucide-react";

import { holdsText, type Shape } from "@/lib/canvas/model";
import type { CanvasEngine, CanvasStyle } from "@/lib/canvas/engine";
import { useCanvas } from "@/lib/canvas/use-canvas";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Divider, StyleControls, SURFACE, ToolButton } from "./CanvasControls";

const GAP = 42;
const MARGIN = 8;
// Stay clear of the title and toolbars.
const TOP = 76;
const BOTTOM = 80;

export function SelectionBar({ engine }: { engine: CanvasEngine }) {
  const visible = useCanvas(
    engine,
    (snapshot) =>
      snapshot.selection.length > 0 && !snapshot.busy && snapshot.editing === null && snapshot.tool === "select",
  );
  return visible ? <Bar engine={engine} /> : null;
}

function Bar({ engine }: { engine: CanvasEngine }) {
  const element = useRef<HTMLDivElement>(null);
  const selection = useCanvas(engine, (snapshot) => snapshot.selection);
  const shapes = useCanvas(engine, (snapshot) => snapshot.shapes);
  const chosen = new Set(selection);
  const selected = shapes.filter((shape) => chosen.has(shape.id));
  const only = selected.length === 1 ? selected[0] : null;
  const show = styleOptions(selected);
  const editable = only && holdsText(only);

  // Follow the selection without rendering React on every frame.
  useLayoutEffect(() => {
    place(element.current, engine);
  });
  useEffect(() => engine.onFrame(() => place(element.current, engine)), [engine]);

  if (!selected.length) return null;
  return (
    <div
      ref={element}
      role="toolbar"
      aria-label="Selected object actions"
      className={cn(
        SURFACE,
        "absolute left-0 top-0 z-10 flex items-center gap-0.5 rounded-xl p-1 animate-in fade-in duration-150 will-change-transform motion-reduce:animate-none",
      )}
    >
      {show.sticky && !show.stroke && (
        <div className="hidden @lg:flex">
          <StyleControls style={styleOf(selected)} show={show} onChange={(patch) => engine.setStyle(patch)} />
        </div>
      )}
      {(show.stroke || show.sticky) && (
        <Popover>
          <PopoverTrigger asChild>
            <ToolButton label="Style" className={cn("@md:size-8 rounded-lg", !show.stroke && "@lg:hidden")}>
              <span className="size-4 rounded-full bg-[conic-gradient(#e11d48,#ea7317,#16a34a,#2f7de1,#8b5cf6,#e11d48)]" />
            </ToolButton>
          </PopoverTrigger>
          <PopoverContent
            side="top"
            className="flex w-auto flex-col gap-1 rounded-2xl p-1.5"
            onCloseAutoFocus={(event) => event.preventDefault()}
          >
            <StyleControls
              style={styleOf(selected)}
              show={{ ...show, width: false, fill: false }}
              onChange={(patch) => engine.setStyle(patch)}
            />
            <StyleControls
              style={styleOf(selected)}
              show={{ width: show.width, fill: show.fill }}
              onChange={(patch) => engine.setStyle(patch)}
            />
          </PopoverContent>
        </Popover>
      )}
      {(show.stroke || show.sticky) && <Divider className="mx-0.5" />}
      {editable && (
        <ToolButton
          label="Edit text"
          shortcut="canvas.edit"
          className="@md:size-8 rounded-lg"
          onClick={() => engine.edit(only.id)}
        >
          <Pencil size={15} />
        </ToolButton>
      )}
      {only?.type === "mindmapNode" && (
        <ToolButton
          label="Add connected idea"
          shortcut="canvas.addConnected"
          className="@md:size-8 rounded-lg"
          onClick={() => engine.addConnected(only, "e")}
        >
          <GitBranch size={15} />
        </ToolButton>
      )}
      {only?.type === "noteEmbed" && (
        <ToolButton
          label="Open note"
          shortcut="canvas.edit"
          className="@md:size-8 rounded-lg"
          onClick={() => engine.edit(only.id)}
        >
          <ExternalLink size={15} />
        </ToolButton>
      )}
      {selected.some((shape) => shape.type !== "connector") && (
        <ToolButton
          label="Duplicate"
          shortcut="canvas.duplicate"
          className="@md:size-8 rounded-lg"
          onClick={() => engine.duplicateSelection()}
        >
          <Copy size={15} />
        </ToolButton>
      )}
      <ToolButton
        label="Delete"
        shortcut="canvas.delete"
        className="@md:size-8 rounded-lg hover:text-destructive"
        onClick={() => engine.deleteSelection()}
      >
        <Trash2 size={15} />
      </ToolButton>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <ToolButton label="More actions" className="@md:size-8 rounded-lg">
            <MoreHorizontal size={15} />
          </ToolButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="max-md:*:min-h-10"
          onCloseAutoFocus={(event) => event.preventDefault()}
        >
          <DropdownMenuItem onSelect={() => engine.reorderSelection("front")}>
            <BringToFront size={15} />
            Bring to front
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => engine.reorderSelection("back")}>
            <SendToBack size={15} />
            Send to back
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function place(element: HTMLElement | null, engine: CanvasEngine) {
  const bounds = engine.getSelectionBounds();
  if (!element || !bounds) return;
  const { width, height } = engine.getSize();
  const own = { width: element.offsetWidth, height: element.offsetHeight };
  const x = Math.max(MARGIN, Math.min(width - own.width - MARGIN, bounds.x + bounds.width / 2 - own.width / 2));
  const above = bounds.y - own.height - GAP;
  // Prefer above, then below, then inside the top of something that fills the view.
  const below = bounds.y + bounds.height + GAP;
  const y = above >= TOP ? above : below + own.height <= height - BOTTOM ? below : TOP;
  element.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.max(TOP, Math.min(height - own.height - BOTTOM, y)))}px)`;
  const offscreen =
    bounds.x > width || bounds.x + bounds.width < 0 || bounds.y > height || bounds.y + bounds.height < 0;
  element.style.visibility = offscreen ? "hidden" : "";
}

function styleOptions(shapes: Shape[]) {
  const has = (...types: Shape["type"][]) => shapes.some((shape) => types.includes(shape.type));
  return {
    sticky: has("sticky"),
    stroke: has("rectangle", "circle", "line", "freehand", "text", "connector"),
    width: has("rectangle", "circle", "line", "freehand", "connector"),
    fill: has("rectangle", "circle"),
  };
}

function styleOf(shapes: Shape[]): CanvasStyle {
  const drawn = shapes.find(
    (shape) => shape.type !== "sticky" && shape.type !== "noteEmbed" && shape.type !== "mindmapNode",
  );
  const solid = shapes.find((shape) => shape.type === "rectangle" || shape.type === "circle");
  const sticky = shapes.find((shape) => shape.type === "sticky");
  return {
    stroke: drawn?.stroke ?? "",
    strokeWidth: drawn?.strokeWidth ?? 0,
    filled: !!solid?.fill && solid.fill !== "transparent",
    sticky: sticky?.type === "sticky" ? sticky.colorIndex : -1,
  };
}
