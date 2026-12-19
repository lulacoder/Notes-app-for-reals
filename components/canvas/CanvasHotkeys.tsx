"use client";

import { useSyncExternalStore, type RefObject } from "react";
import { useHotkey, useHotkeys } from "@tanstack/react-hotkeys";

import type { CanvasCommand, CanvasEngine } from "@/lib/canvas/engine";
import { useCanvas } from "@/lib/canvas/use-canvas";
import { appHotkeys } from "@/lib/hotkeys";

// Where the keyboard is, as far as the canvas is concerned:
// - "away": focus is outside the editor, such as in the sidebar or a dialog
// - "canvas": focus is in the editor, or nowhere in particular (on the page itself)
// - "control": focus is on a button or link in the editor, which keeps Space and Tab
type CanvasFocus = "away" | "canvas" | "control";

interface CanvasHotkeysProps {
  engine: CanvasEngine;
  // The editor's outermost element.
  root: RefObject<HTMLElement | null>;
  onFind: () => void;
  onShortcuts: () => void;
  onToggleFullWindow: () => void;
  onLeaveFullWindow: () => void;
}

/**
 * The canvas editor's keyboard shortcuts. Render it inside the editor's `canvas` scope, whose
 * provider skips text fields (so the canvas's own text editor and the title keep every key).
 */
export function CanvasHotkeys({
  engine,
  root,
  onFind,
  onShortcuts,
  onToggleFullWindow,
  onLeaveFullWindow,
}: CanvasHotkeysProps) {
  const focus = useCanvasFocus(root);
  const here = focus !== "away";
  const canAddConnected = useCanvas(engine, () => engine.canAddConnected());

  function run(command: CanvasCommand) {
    return () => {
      engine.runCommand(command);
    };
  }

  useHotkey(appHotkeys["canvas.find"], onFind, { enabled: here });
  useHotkey(appHotkeys["help.shortcuts"], onShortcuts, { enabled: here });
  useHotkey(appHotkeys["canvas.fullWindow"], onToggleFullWindow, { enabled: here });
  useHotkey(
    appHotkeys["canvas.cancel"],
    () => {
      if (!engine.runCommand("cancel")) onLeaveFullWindow();
    },
    { enabled: here },
  );
  // A hold, not a press: the engine pans until this same physical key comes back up.
  useHotkey(appHotkeys["canvas.panHold"], (event) => engine.holdToPan(event.code), {
    enabled: focus === "canvas",
  });
  // Tab moves focus as usual unless it adds an idea to the selected one.
  useHotkey(appHotkeys["canvas.addConnected"], run("addConnected"), {
    enabled: focus === "canvas" && canAddConnected,
  });

  useHotkeys(
    [
      { hotkey: appHotkeys["canvas.tool.select"], callback: run({ tool: "select" }) },
      { hotkey: appHotkeys["canvas.tool.pan"], callback: run({ tool: "pan" }) },
      { hotkey: appHotkeys["canvas.tool.sticky"], callback: run({ tool: "sticky" }) },
      { hotkey: appHotkeys["canvas.tool.sticky.alt"], callback: run({ tool: "sticky" }) },
      { hotkey: appHotkeys["canvas.tool.text"], callback: run({ tool: "text" }) },
      { hotkey: appHotkeys["canvas.tool.pen"], callback: run({ tool: "pen" }) },
      { hotkey: appHotkeys["canvas.tool.pen.alt"], callback: run({ tool: "pen" }) },
      { hotkey: appHotkeys["canvas.tool.eraser"], callback: run({ tool: "eraser" }) },
      { hotkey: appHotkeys["canvas.tool.rectangle"], callback: run({ tool: "rectangle" }) },
      { hotkey: appHotkeys["canvas.tool.ellipse"], callback: run({ tool: "circle" }) },
      { hotkey: appHotkeys["canvas.tool.ellipse.alt"], callback: run({ tool: "circle" }) },
      { hotkey: appHotkeys["canvas.tool.arrow"], callback: run({ tool: "arrow" }) },
      { hotkey: appHotkeys["canvas.tool.line"], callback: run({ tool: "line" }) },
      { hotkey: appHotkeys["canvas.tool.mindmap"], callback: run({ tool: "mindmap" }) },
      { hotkey: appHotkeys["canvas.zoom.in"], callback: run("zoomIn") },
      { hotkey: appHotkeys["canvas.zoom.in.alt"], callback: run("zoomIn") },
      { hotkey: appHotkeys["canvas.zoom.in.mod"], callback: run("zoomIn") },
      { hotkey: appHotkeys["canvas.zoom.out"], callback: run("zoomOut") },
      { hotkey: appHotkeys["canvas.zoom.out.alt"], callback: run("zoomOut") },
      { hotkey: appHotkeys["canvas.zoom.out.mod"], callback: run("zoomOut") },
      { hotkey: appHotkeys["canvas.zoom.reset"], callback: run("zoomReset") },
      { hotkey: appHotkeys["canvas.zoom.reset.mod"], callback: run("zoomReset") },
      { hotkey: appHotkeys["canvas.zoom.fitAll"], callback: run("fitAll") },
      { hotkey: appHotkeys["canvas.zoom.fitSelection"], callback: run("fitSelection") },
      { hotkey: appHotkeys["canvas.edit"], callback: run("edit") },
      { hotkey: appHotkeys["canvas.selectAll"], callback: run("selectAll") },
      { hotkey: appHotkeys["canvas.duplicate"], callback: run("duplicate") },
      { hotkey: appHotkeys["canvas.delete"], callback: run("delete") },
      { hotkey: appHotkeys["canvas.delete.alt"], callback: run("delete") },
      { hotkey: appHotkeys["canvas.undo"], callback: run("undo") },
      { hotkey: appHotkeys["canvas.redo"], callback: run("redo") },
      { hotkey: appHotkeys["canvas.redo.alt"], callback: run("redo") },
      { hotkey: appHotkeys["canvas.arrange.front"], callback: run("bringToFront") },
      { hotkey: appHotkeys["canvas.arrange.back"], callback: run("sendToBack") },
      { hotkey: appHotkeys["canvas.nudge.left"], callback: run({ nudge: "left" }) },
      { hotkey: appHotkeys["canvas.nudge.right"], callback: run({ nudge: "right" }) },
      { hotkey: appHotkeys["canvas.nudge.up"], callback: run({ nudge: "up" }) },
      { hotkey: appHotkeys["canvas.nudge.down"], callback: run({ nudge: "down" }) },
      { hotkey: appHotkeys["canvas.nudge.left.far"], callback: run({ nudge: "left", far: true }) },
      { hotkey: appHotkeys["canvas.nudge.right.far"], callback: run({ nudge: "right", far: true }) },
      { hotkey: appHotkeys["canvas.nudge.up.far"], callback: run({ nudge: "up", far: true }) },
      { hotkey: appHotkeys["canvas.nudge.down.far"], callback: run({ nudge: "down", far: true }) },
    ],
    { enabled: here },
  );

  return null;
}

// A hotkey `target` follows focus into one element, but the canvas also takes keys while
// nothing is focused: on arrival, and after its menus close without handing focus back.
// The library has no target for "this element or nowhere", so focus is followed here.
function useCanvasFocus(root: RefObject<HTMLElement | null>): CanvasFocus {
  return useSyncExternalStore(
    subscribeToFocus,
    () => focusOf(root.current),
    () => "away",
  );
}

function subscribeToFocus(onChange: () => void) {
  // Focus falls back to the page without a focus event when the focused element is removed,
  // such as a menu item as its menu closes. The key release or click that closed it follows.
  const options = { capture: true };
  document.addEventListener("focusin", onChange);
  document.addEventListener("focusout", onChange);
  window.addEventListener("keyup", onChange, options);
  window.addEventListener("click", onChange);
  return () => {
    document.removeEventListener("focusin", onChange);
    document.removeEventListener("focusout", onChange);
    window.removeEventListener("keyup", onChange, options);
    window.removeEventListener("click", onChange);
  };
}

function focusOf(editor: HTMLElement | null): CanvasFocus {
  if (!editor) return "away";
  const focused = document.activeElement;
  if (!focused || focused === document.body) return "canvas";
  if (!editor.contains(focused)) return "away";
  return focused.closest("button, a") ? "control" : "canvas";
}
