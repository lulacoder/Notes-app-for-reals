import type { AppHotkeyInput } from "@tanstack/react-hotkeys";

// Notes workspace shortcuts, registered under the "workspace" scope (see WorkspaceShell).
export const NOTES_HOTKEYS = {
  "note.new": {
    hotkey: "Alt+Shift+N",
    scope: "workspace",
    // Works while typing, so a new note is one key press away from the editor.
    options: { ignoreInputs: false, requireReset: true },
    meta: { name: "New note", group: "Notes" },
  },
  "note.togglePin": {
    hotkey: "Alt+Shift+P",
    scope: "workspace",
    options: { requireReset: true },
    meta: { name: "Pin or unpin note", description: "Works on the selected note", group: "Notes" },
  },
  "note.next": {
    hotkey: "Alt+Shift+ArrowDown",
    scope: "workspace",
    options: { requireReset: true },
    meta: { name: "Next note", group: "Notes" },
  },
  "note.prev": {
    hotkey: "Alt+Shift+ArrowUp",
    scope: "workspace",
    options: { requireReset: true },
    meta: { name: "Previous note", group: "Notes" },
  },
} as const satisfies Record<string, AppHotkeyInput>;
