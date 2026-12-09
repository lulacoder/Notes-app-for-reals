import type { AppHotkeyInput } from "@tanstack/react-hotkeys";

// Notes workspace shortcuts, registered under the "workspace" scope (see WorkspaceShell).
// Ids are a storage contract: saved custom bindings are keyed by id.
// Alt+Shift chords skip T, I and A, which Chrome on Windows and Linux keeps for itself.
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
  "note.trash": {
    hotkey: "Alt+Shift+Backspace",
    scope: "workspace",
    // Not while typing, where Backspace is for deleting text. The toast offers undo.
    options: { requireReset: true },
    meta: { name: "Move note to trash", description: "Works on the selected note", group: "Notes" },
  },
  "note.search": {
    hotkey: "/",
    scope: "workspace",
    meta: { name: "Search notes", description: "Filter the notes list", group: "Notes" },
  },
  "note.toggleView": {
    hotkey: "Alt+Shift+V",
    scope: "workspace",
    options: { requireReset: true },
    meta: { name: "Switch between list and grid", group: "Notes" },
  },
  "trash.search": {
    hotkey: "/",
    scope: "trash",
    meta: { name: "Search recently deleted", description: "On the recently deleted page", group: "Notes" },
  },
  // Editor shortcuts work while typing in the note.
  "note.switchField": {
    hotkey: "Alt+Shift+Enter",
    scope: "workspace",
    options: { ignoreInputs: false, requireReset: true },
    meta: { name: "Switch between title and text", group: "Editor" },
  },
  "note.history": {
    hotkey: "Alt+Shift+H",
    scope: "workspace",
    options: { ignoreInputs: false, requireReset: true },
    meta: { name: "Version history", description: "Open or close", group: "Editor" },
  },
  "note.tags": {
    hotkey: "Alt+Shift+M",
    scope: "workspace",
    options: { ignoreInputs: false, requireReset: true },
    meta: { name: "Manage tags", description: "Open or close the note's tags", group: "Editor" },
  },
  "note.createTask": {
    hotkey: "Alt+Shift+K",
    scope: "workspace",
    options: { ignoreInputs: false, requireReset: true },
    meta: {
      name: "Create task",
      description: "From the selected text, or the line the cursor is on",
      group: "Editor",
    },
  },
} as const satisfies Record<string, AppHotkeyInput>;
