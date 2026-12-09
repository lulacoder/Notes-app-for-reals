import type { AppHotkeyInput } from "@tanstack/react-hotkeys";

// Canvas shortcuts (group "Canvas"). Ids are a storage contract: saved custom bindings are keyed by id.
// Editor shortcuts fire in the "canvas" scope, which CanvasEditor provides, so they win over
// dashboard-wide keys while the canvas has the keyboard. The canvas registers the global
// `help.shortcuts` (`?`) in its own scope, so the one binding opens the canvas's shortcuts there. The list page's fire in
// "canvas-list". Entries sharing a `name` are alternate keys for one action; the canvas's own
// shortcuts dialog shows them on one row.
const NUDGE = "Moves the selection, or the view when nothing is selected";

export const CANVAS_HOTKEYS = {
  // Moving around
  "canvas.panHold": {
    hotkey: "Space",
    scope: "canvas",
    options: { requireReset: true },
    meta: { name: "Pan", description: "Hold, then drag", group: "Canvas" },
  },
  "canvas.zoom.in": { hotkey: "+", scope: "canvas", meta: { name: "Zoom in", group: "Canvas" } },
  "canvas.zoom.in.alt": { hotkey: "=", scope: "canvas", meta: { name: "Zoom in", group: "Canvas" } },
  "canvas.zoom.in.mod": { hotkey: "Mod+=", scope: "canvas", meta: { name: "Zoom in", group: "Canvas" } },
  "canvas.zoom.out": { hotkey: "-", scope: "canvas", meta: { name: "Zoom out", group: "Canvas" } },
  "canvas.zoom.out.alt": { hotkey: "_", scope: "canvas", meta: { name: "Zoom out", group: "Canvas" } },
  "canvas.zoom.out.mod": { hotkey: "Mod+-", scope: "canvas", meta: { name: "Zoom out", group: "Canvas" } },
  "canvas.zoom.reset": { hotkey: "Shift+0", scope: "canvas", meta: { name: "Zoom to 100%", group: "Canvas" } },
  "canvas.zoom.reset.mod": { hotkey: "Mod+0", scope: "canvas", meta: { name: "Zoom to 100%", group: "Canvas" } },
  "canvas.zoom.fitAll": { hotkey: "Shift+1", scope: "canvas", meta: { name: "Fit everything", group: "Canvas" } },
  "canvas.zoom.fitSelection": {
    hotkey: "Shift+2",
    scope: "canvas",
    meta: { name: "Zoom to selection", group: "Canvas" },
  },
  "canvas.find": { hotkey: "Mod+F", scope: "canvas", meta: { name: "Find on canvas", group: "Canvas" } },
  "canvas.fullWindow": {
    hotkey: "F",
    scope: "canvas",
    options: { requireReset: true },
    meta: { name: "Full window", description: "Turn on or off", group: "Canvas" },
  },

  // Tools
  "canvas.tool.select": { hotkey: "V", scope: "canvas", meta: { name: "Select", group: "Canvas" } },
  "canvas.tool.pan": { hotkey: "H", scope: "canvas", meta: { name: "Move around", group: "Canvas" } },
  "canvas.tool.sticky": { hotkey: "S", scope: "canvas", meta: { name: "Sticky note", group: "Canvas" } },
  "canvas.tool.sticky.alt": { hotkey: "N", scope: "canvas", meta: { name: "Sticky note", group: "Canvas" } },
  "canvas.tool.text": { hotkey: "T", scope: "canvas", meta: { name: "Text", group: "Canvas" } },
  "canvas.tool.pen": { hotkey: "P", scope: "canvas", meta: { name: "Draw", group: "Canvas" } },
  "canvas.tool.pen.alt": { hotkey: "D", scope: "canvas", meta: { name: "Draw", group: "Canvas" } },
  "canvas.tool.eraser": { hotkey: "E", scope: "canvas", meta: { name: "Eraser", group: "Canvas" } },
  "canvas.tool.rectangle": { hotkey: "R", scope: "canvas", meta: { name: "Rectangle", group: "Canvas" } },
  "canvas.tool.ellipse": { hotkey: "O", scope: "canvas", meta: { name: "Ellipse", group: "Canvas" } },
  "canvas.tool.ellipse.alt": { hotkey: "C", scope: "canvas", meta: { name: "Ellipse", group: "Canvas" } },
  "canvas.tool.arrow": { hotkey: "A", scope: "canvas", meta: { name: "Arrow", group: "Canvas" } },
  "canvas.tool.line": { hotkey: "L", scope: "canvas", meta: { name: "Line", group: "Canvas" } },
  "canvas.tool.mindmap": { hotkey: "M", scope: "canvas", meta: { name: "Mind map", group: "Canvas" } },

  // Editing
  "canvas.cancel": {
    hotkey: "Escape",
    scope: "canvas",
    meta: {
      name: "Cancel",
      description: "Stops a drag, then goes back to Select, clears the selection, and leaves full window",
      group: "Canvas",
    },
  },
  "canvas.edit": {
    hotkey: "Enter",
    scope: "canvas",
    meta: { name: "Edit text", description: "Opens a selected note", group: "Canvas" },
  },
  "canvas.addConnected": {
    hotkey: "Tab",
    scope: "canvas",
    meta: { name: "Add connected idea", description: "With a mind map idea selected", group: "Canvas" },
  },
  "canvas.selectAll": { hotkey: "Mod+A", scope: "canvas", meta: { name: "Select all", group: "Canvas" } },
  "canvas.duplicate": { hotkey: "Mod+D", scope: "canvas", meta: { name: "Duplicate", group: "Canvas" } },
  "canvas.delete": { hotkey: "Backspace", scope: "canvas", meta: { name: "Delete", group: "Canvas" } },
  "canvas.delete.alt": { hotkey: "Delete", scope: "canvas", meta: { name: "Delete", group: "Canvas" } },
  "canvas.undo": { hotkey: "Mod+Z", scope: "canvas", meta: { name: "Undo", group: "Canvas" } },
  "canvas.redo": { hotkey: "Mod+Shift+Z", scope: "canvas", meta: { name: "Redo", group: "Canvas" } },
  "canvas.redo.alt": { hotkey: "Mod+Y", scope: "canvas", meta: { name: "Redo", group: "Canvas" } },
  "canvas.arrange.front": { hotkey: "]", scope: "canvas", meta: { name: "Bring to front", group: "Canvas" } },
  "canvas.arrange.back": { hotkey: "[", scope: "canvas", meta: { name: "Send to back", group: "Canvas" } },
  "canvas.nudge.left": { hotkey: "ArrowLeft", scope: "canvas", meta: { name: "Nudge", description: NUDGE, group: "Canvas" } },
  "canvas.nudge.right": { hotkey: "ArrowRight", scope: "canvas", meta: { name: "Nudge", description: NUDGE, group: "Canvas" } },
  "canvas.nudge.up": { hotkey: "ArrowUp", scope: "canvas", meta: { name: "Nudge", description: NUDGE, group: "Canvas" } },
  "canvas.nudge.down": { hotkey: "ArrowDown", scope: "canvas", meta: { name: "Nudge", description: NUDGE, group: "Canvas" } },
  "canvas.nudge.left.far": {
    hotkey: "Shift+ArrowLeft",
    scope: "canvas",
    meta: { name: "Nudge further", description: NUDGE, group: "Canvas" },
  },
  "canvas.nudge.right.far": {
    hotkey: "Shift+ArrowRight",
    scope: "canvas",
    meta: { name: "Nudge further", description: NUDGE, group: "Canvas" },
  },
  "canvas.nudge.up.far": {
    hotkey: "Shift+ArrowUp",
    scope: "canvas",
    meta: { name: "Nudge further", description: NUDGE, group: "Canvas" },
  },
  "canvas.nudge.down.far": {
    hotkey: "Shift+ArrowDown",
    scope: "canvas",
    meta: { name: "Nudge further", description: NUDGE, group: "Canvas" },
  },
  "canvas.rename.cancel": {
    hotkey: "Escape",
    scope: "canvas",
    // Registered on the title field itself, so it gets the key while typing there.
    meta: { name: "Cancel renaming", description: "While editing the canvas title", group: "Canvas" },
  },

  // Canvas list
  "canvas.new": {
    hotkey: "Alt+Shift+N",
    scope: "canvas-list",
    // Takes the key from "New note" on this page, and works while typing like it does.
    options: { ignoreInputs: false, requireReset: true },
    meta: { name: "New canvas", description: "On the canvas list", group: "Canvas" },
  },
  "canvas.search": {
    hotkey: "/",
    scope: "canvas-list",
    meta: { name: "Search canvases", description: "On the canvas list", group: "Canvas" },
  },
} as const satisfies Record<string, AppHotkeyInput>;
