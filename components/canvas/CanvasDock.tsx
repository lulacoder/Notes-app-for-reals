"use client";

import {
  ArrowUpRight,
  Circle,
  Eraser,
  FileText,
  GitBranch,
  Hand,
  Minus,
  MousePointer2,
  Pencil,
  Shapes,
  Square,
  StickyNote,
  Type,
} from "lucide-react";
import type { AppHotkeyId } from "@tanstack/react-hotkeys";

import type { Tool } from "@/lib/canvas/model";
import type { CanvasEngine } from "@/lib/canvas/engine";
import { useCanvas } from "@/lib/canvas/use-canvas";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Divider, StyleControls, SURFACE, ToolButton } from "./CanvasControls";

interface ToolItem {
  id: Tool;
  label: string;
  shortcut: AppHotkeyId;
  Icon: typeof Square;
}

const TOOLS: ToolItem[][] = [
  [
    { id: "select", label: "Select", shortcut: "canvas.tool.select", Icon: MousePointer2 },
    { id: "pan", label: "Move around", shortcut: "canvas.tool.pan", Icon: Hand },
  ],
  [
    { id: "sticky", label: "Sticky note", shortcut: "canvas.tool.sticky", Icon: StickyNote },
    { id: "text", label: "Text", shortcut: "canvas.tool.text", Icon: Type },
    { id: "pen", label: "Draw", shortcut: "canvas.tool.pen", Icon: Pencil },
    { id: "eraser", label: "Eraser", shortcut: "canvas.tool.eraser", Icon: Eraser },
  ],
];
const SHAPES: ToolItem[] = [
  { id: "rectangle", label: "Rectangle", shortcut: "canvas.tool.rectangle", Icon: Square },
  { id: "circle", label: "Ellipse", shortcut: "canvas.tool.ellipse", Icon: Circle },
  { id: "arrow", label: "Arrow", shortcut: "canvas.tool.arrow", Icon: ArrowUpRight },
  { id: "line", label: "Line", shortcut: "canvas.tool.line", Icon: Minus },
  { id: "mindmap", label: "Mind map", shortcut: "canvas.tool.mindmap", Icon: GitBranch },
];

const STYLED: Partial<Record<Tool, { stroke?: boolean; width?: boolean; fill?: boolean; sticky?: boolean }>> = {
  pen: { stroke: true, width: true },
  line: { stroke: true, width: true },
  arrow: { stroke: true, width: true },
  rectangle: { stroke: true, width: true, fill: true },
  circle: { stroke: true, width: true, fill: true },
  text: { stroke: true },
  sticky: { sticky: true },
};

export function CanvasDock({ engine, onEmbed }: { engine: CanvasEngine; onEmbed: () => void }) {
  const tool = useCanvas(engine, (snapshot) => snapshot.tool);
  const style = useCanvas(engine, (snapshot) => snapshot.style);
  const styled = STYLED[tool];
  const shape = SHAPES.find((item) => item.id === tool);
  const ShapeIcon = shape?.Icon ?? Shapes;

  function toolButton({ id, label, shortcut, Icon }: ToolItem) {
    return (
      <ToolButton
        key={id}
        label={label}
        shortcut={shortcut}
        active={tool === id}
        className="@2xl:size-10"
        onClick={() => engine.setTool(id)}
      >
        <Icon size={18} strokeWidth={1.9} />
      </ToolButton>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex flex-col items-center gap-2 px-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
      {styled && (
        <div
          key={tool}
          role="group"
          aria-label="Tool style"
          className={cn(
            SURFACE,
            "pointer-events-auto flex max-w-full flex-wrap items-center justify-center p-1 animate-in fade-in slide-in-from-bottom-1 duration-150 motion-reduce:animate-none",
          )}
        >
          <StyleControls style={style} show={styled} onChange={(patch) => engine.setStyle(patch)} />
        </div>
      )}
      <div
        role="toolbar"
        aria-label="Canvas tools"
        className={cn(SURFACE, "pointer-events-auto flex items-center gap-0.5 p-1.5")}
      >
        {TOOLS[0].map(toolButton)}
        <Divider className="hidden @sm:block" />
        {TOOLS[1].map(toolButton)}
        <Divider className="hidden @sm:block" />
        <div className="hidden items-center gap-0.5 @2xl:flex">{SHAPES.map(toolButton)}</div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <ToolButton label="Shapes" active={shape !== undefined} className="@2xl:hidden">
              <ShapeIcon size={18} strokeWidth={1.9} />
            </ToolButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            side="top"
            align="end"
            sideOffset={12}
            className="max-md:*:min-h-10"
            onCloseAutoFocus={(event) => event.preventDefault()}
          >
            {SHAPES.map(({ id, label, Icon }) => (
              <DropdownMenuItem key={id} onSelect={() => engine.setTool(id)}>
                <Icon size={16} />
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <Divider className="hidden @2xl:block" />
        <ToolButton label="Add a note" className="@2xl:size-10" onClick={onEmbed}>
          <FileText size={18} strokeWidth={1.9} />
        </ToolButton>
      </div>
    </div>
  );
}
