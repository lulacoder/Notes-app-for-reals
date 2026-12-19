"use client";

import type { ComponentProps, ReactNode } from "react";
import { useAppHotkeys, useFormatForDisplay, type AppHotkeyId } from "@tanstack/react-hotkeys";

import { INK, STICKY_COLORS, STROKE_COLORS, STROKE_WIDTHS } from "@/lib/canvas/model";
import type { CanvasStyle } from "@/lib/canvas/engine";
import { cn } from "@/lib/utils";

// Floating panels stay opaque. Blurring a canvas that repaints every frame costs smoothness.
export const SURFACE =
  "rounded-2xl border border-border/70 bg-popover text-popover-foreground shadow-[0_1px_2px_rgb(0_0_0/0.05),0_10px_30px_-8px_rgb(0_0_0/0.16)] dark:shadow-[0_10px_30px_-8px_rgb(0_0_0/0.7)]";

interface ToolButtonProps extends ComponentProps<"button"> {
  label: string;
  // Shown in the tooltip with the user's current keys.
  shortcut?: AppHotkeyId;
  active?: boolean;
  tip?: "top" | "bottom" | "none";
  children: ReactNode;
}

export function ToolButton({ label, shortcut, active, tip = "top", className, children, ...props }: ToolButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      // Clicking a control leaves the keyboard with the canvas.
      onMouseDown={(event) => event.preventDefault()}
      {...props}
      className={cn(
        "group/tool relative grid size-9 shrink-0 place-items-center rounded-xl text-foreground/75 transition-[background-color,color,transform] duration-150 hover:bg-accent hover:text-foreground active:scale-92 disabled:pointer-events-none disabled:opacity-35 motion-reduce:active:scale-100 data-[state=open]:bg-accent",
        active && "bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground",
        className,
      )}
    >
      {children}
      {tip !== "none" && (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute left-1/2 z-10 hidden -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-lg bg-foreground px-2 py-1 text-xs font-medium text-background opacity-0 transition-opacity duration-100 group-hover/tool:opacity-100 group-hover/tool:delay-400 group-focus-visible/tool:opacity-100 group-active/tool:opacity-0 group-active/tool:delay-0 group-data-[state=open]/tool:hidden [@media(hover:hover)]:flex",
            tip === "top" ? "bottom-full mb-3" : "top-full mt-3",
          )}
        >
          {label}
          {shortcut && <ShortcutLabel id={shortcut} />}
        </span>
      )}
    </button>
  );
}

function ShortcutLabel({ id }: { id: AppHotkeyId }) {
  const hotkey = useAppHotkeys()[id].hotkey;
  const formatForDisplay = useFormatForDisplay();
  return hotkey ? <kbd className="font-sans opacity-60">{formatForDisplay(hotkey)}</kbd> : null;
}

export function Divider({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("mx-1 h-5 w-px shrink-0 bg-border", className)} />;
}

function Swatch({
  label,
  active,
  color,
  onClick,
}: {
  label: string;
  active: boolean;
  color: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className="grid size-8 shrink-0 place-items-center rounded-full transition-transform hover:scale-110 motion-reduce:hover:scale-100"
    >
      <span
        className={cn(
          "size-5 rounded-full ring-1 ring-inset ring-black/10 dark:ring-white/15",
          color === INK && "bg-foreground",
          active && "outline-2 outline-offset-2 outline-primary",
        )}
        style={color === INK ? undefined : { background: color }}
      />
    </button>
  );
}

interface StyleControlsProps {
  style: CanvasStyle;
  show: { stroke?: boolean; width?: boolean; fill?: boolean; sticky?: boolean };
  onChange: (patch: Partial<CanvasStyle>) => void;
}

export function StyleControls({ style, show, onChange }: StyleControlsProps) {
  return (
    <>
      {show.sticky && (
        <div role="group" aria-label="Sticky note color" className="flex">
          {STICKY_COLORS.map((color, index) => (
            <Swatch
              key={color.name}
              label={`${color.name} sticky note`}
              color={color.bg}
              active={style.sticky === index}
              onClick={() => onChange({ sticky: index })}
            />
          ))}
        </div>
      )}
      {show.stroke && (
        <div role="group" aria-label="Color" className="flex">
          {STROKE_COLORS.map((color) => (
            <Swatch
              key={color.value}
              label={color.name}
              color={color.value}
              active={style.stroke === color.value}
              onClick={() => onChange({ stroke: color.value })}
            />
          ))}
        </div>
      )}
      {(show.width || show.fill) && (
        <div className="flex items-center">
          {show.stroke && <Divider className="max-[480px]:hidden" />}
          {show.width && (
            <div role="group" aria-label="Line thickness" className="flex">
              {STROKE_WIDTHS.map((width) => (
                <ToolButton
                  key={width.value}
                  label={`${width.name} line`}
                  tip="none"
                  active={style.strokeWidth === width.value}
                  className="size-8 rounded-lg"
                  onClick={() => onChange({ strokeWidth: width.value })}
                >
                  <span className="w-4 rounded-full bg-current" style={{ height: 1 + width.value / 2 }} />
                </ToolButton>
              ))}
            </div>
          )}
          {show.fill && (
            <ToolButton
              label="Fill"
              tip="none"
              active={style.filled}
              className="size-8 rounded-lg"
              onClick={() => onChange({ filled: !style.filled })}
            >
              <span className="size-4 rounded-[5px] border-2 border-current bg-current/25" />
            </ToolButton>
          )}
        </div>
      )}
    </>
  );
}
