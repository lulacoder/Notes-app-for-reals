import type { AppHotkeyInput } from "@tanstack/react-hotkeys";

// Board shortcuts (group "Boards"), active while the "kanban" scope is mounted (see app/(dashboard)/kanban/layout.tsx).
// Ids are a storage contract: saved custom bindings are keyed by id.
export const KANBAN_HOTKEYS = {
  "board.newTask": {
    hotkey: "N",
    scope: "kanban",
    meta: { name: "New task", description: "Adds to the column you're in, or the first column", group: "Boards" },
  },
  "board.newColumn": {
    hotkey: "C",
    scope: "kanban",
    meta: { name: "New column", group: "Boards" },
  },
  "board.search": {
    hotkey: "/",
    scope: "kanban",
    meta: { name: "Search tasks", group: "Boards" },
  },
  "board.new": {
    hotkey: "Alt+Shift+N",
    scope: "kanban",
    options: { requireReset: true },
    meta: { name: "New board", group: "Boards" },
  },
  "board.next": {
    hotkey: "Alt+Shift+ArrowDown",
    scope: "kanban",
    options: { requireReset: true },
    meta: { name: "Next board", group: "Boards" },
  },
  "board.prev": {
    hotkey: "Alt+Shift+ArrowUp",
    scope: "kanban",
    options: { requireReset: true },
    meta: { name: "Previous board", group: "Boards" },
  },
  "board.toggleList": {
    hotkey: "Alt+Shift+B",
    scope: "kanban",
    options: { requireReset: true },
    meta: { name: "Show or hide board list", group: "Boards" },
  },
  "board.focusUp": {
    hotkey: "ArrowUp",
    scope: "kanban",
    meta: { name: "Task above", description: "Moves focus within a column", group: "Boards" },
  },
  "board.focusDown": {
    hotkey: "ArrowDown",
    scope: "kanban",
    meta: { name: "Task below", description: "Moves focus within a column", group: "Boards" },
  },
  "board.focusLeft": {
    hotkey: "ArrowLeft",
    scope: "kanban",
    meta: { name: "Column to the left", description: "Moves focus to the previous column", group: "Boards" },
  },
  "board.focusRight": {
    hotkey: "ArrowRight",
    scope: "kanban",
    meta: { name: "Column to the right", description: "Moves focus to the next column", group: "Boards" },
  },
  "board.moveTaskLeft": {
    hotkey: "Shift+ArrowLeft",
    scope: "kanban",
    options: { requireReset: true },
    meta: { name: "Move task to previous column", description: "Moves the focused task", group: "Boards" },
  },
  "board.moveTaskRight": {
    hotkey: "Shift+ArrowRight",
    scope: "kanban",
    options: { requireReset: true },
    meta: { name: "Move task to next column", description: "Moves the focused task", group: "Boards" },
  },
  // Task dialog shortcuts. The dialog registers them in its own exclusive scope; this
  // declared scope keeps rebinding conflict checks apart from shortcuts elsewhere.
  "task.save": {
    hotkey: "Mod+Enter",
    scope: "kanban-task",
    // Explicit, so a custom binding keeps working while typing (and must keep a modifier).
    options: { ignoreInputs: false, requireReset: true },
    meta: { name: "Save task", description: "In the task dialog, even while typing", group: "Boards" },
  },
  "task.openNote": {
    hotkey: "Alt+Shift+O",
    scope: "kanban-task",
    options: { ignoreInputs: false, requireReset: true },
    meta: { name: "Open linked note", description: "In the task dialog", group: "Boards" },
  },
} as const satisfies Record<string, AppHotkeyInput>;
