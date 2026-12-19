"use client";

import { useLayoutEffect, useRef, useState } from "react";

import { holdsText, MAX_TEXT_LENGTH, type Shape } from "@/lib/canvas/model";
import { shapeBounds } from "@/lib/canvas/geometry";
import { textColor } from "@/lib/canvas/render";
import { fontFamily, layoutText } from "@/lib/canvas/text";
import type { CanvasEngine } from "@/lib/canvas/engine";
import { useCanvas } from "@/lib/canvas/use-canvas";

interface CanvasTextEditorProps {
  engine: CanvasEngine;
  dark: boolean;
  onDone: () => void;
}

// Type straight onto the canvas, exactly where the words will stay.
export function CanvasTextEditor(props: CanvasTextEditorProps) {
  const editing = useCanvas(props.engine, (snapshot) => snapshot.editing);
  return editing ? <TextField key={editing} id={editing} {...props} /> : null;
}

function TextField({ id, engine, dark, onDone }: CanvasTextEditorProps & { id: string }) {
  const layer = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const shape = useCanvas(engine, engine.getEditingShape);
  const [value, setValue] = useState(() => (shape && holdsText(shape) ? (shape.text ?? "") : ""));

  useLayoutEffect(() => {
    function follow() {
      const { x, y, zoom } = engine.getView();
      if (layer.current) layer.current.style.transform = `translate(${x}px, ${y}px) scale(${zoom})`;
    }
    follow();
    field.current?.focus({ preventScroll: true });
    field.current?.select();
    return engine.onFrame(follow);
  }, [engine]);

  const layout = shape && layoutText(shape);
  if (!shape || !layout) return null;

  function finish() {
    engine.finishEditing();
    onDone();
  }

  const bounds = shapeBounds(shape);
  const label = shape.type === "mindmapNode";
  return (
    <div ref={layer} className="pointer-events-none absolute left-0 top-0 z-10 size-0 origin-top-left">
      <textarea
        ref={field}
        aria-label="Text"
        value={value}
        maxLength={MAX_TEXT_LENGTH}
        placeholder={placeholder(shape)}
        spellCheck
        onChange={(event) => {
          setValue(event.target.value);
          engine.setEditingText(event.target.value);
        }}
        onBlur={() => {
          // Editing may already have moved on to another object.
          if (engine.getSnapshot().editing === id) engine.finishEditing();
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.nativeEvent.isComposing) return;
          const submit = event.key === "Enter" && (event.metaKey || event.ctrlKey || (label && !event.shiftKey));
          if (submit || event.key === "Escape" || event.key === "Tab") {
            event.preventDefault();
            finish();
          }
        }}
        className="pointer-events-auto absolute resize-none overflow-hidden bg-transparent p-0 caret-primary outline-none placeholder:text-current placeholder:opacity-40 focus-visible:ring-0!"
        style={{
          left: layout.x,
          top: layout.y,
          width: shape.type === "text" ? Math.max(layout.width + layout.fontSize, layout.fontSize * 8) : layout.width,
          height:
            shape.type === "sticky"
              ? Math.max(layout.lineHeight, bounds.height - 32)
              : Math.max(1, layout.lines.length) * layout.lineHeight,
          fontFamily: fontFamily(),
          fontSize: layout.fontSize,
          fontWeight: layout.weight,
          lineHeight: `${layout.lineHeight}px`,
          textAlign: layout.align,
          whiteSpace: shape.type === "text" ? "pre" : "pre-wrap",
          overflowWrap: "break-word",
          color: textColor(shape, dark),
        }}
      />
    </div>
  );
}

function placeholder(shape: Shape) {
  if (shape.type === "rectangle" || shape.type === "circle") return "Label";
  return shape.type === "mindmapNode" ? "Idea" : "Type something";
}
