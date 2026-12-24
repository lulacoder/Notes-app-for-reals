import type { AppHotkeyInput } from "@tanstack/react-hotkeys";

// Dashboard-wide shortcuts. Ids are a storage contract: saved custom bindings are keyed by id.
export const GLOBAL_HOTKEYS = {
  "nav.search": {
    hotkey: "Mod+K",
    options: { requireReset: true },
    meta: { name: "Search", description: "Open or close the quick switcher", group: "Navigation" },
  },
  "assistant.toggle": {
    hotkey: "Mod+J",
    options: { requireReset: true },
    meta: { name: "Assistant", description: "Open or close the assistant", group: "Navigation" },
  },
  "nav.notes": { hotkey: ["G", "N"], meta: { name: "Go to notes", group: "Navigation" } },
  "nav.canvas": { hotkey: ["G", "C"], meta: { name: "Go to canvas", group: "Navigation" } },
  "nav.boards": { hotkey: ["G", "B"], meta: { name: "Go to boards", group: "Navigation" } },
  "nav.trash": { hotkey: ["G", "T"], meta: { name: "Go to recently deleted", group: "Navigation" } },
  "nav.account": { hotkey: ["G", "A"], meta: { name: "Go to account", group: "Navigation" } },
  "nav.admin": { hotkey: ["G", "D"], meta: { name: "Go to admin panel", group: "Navigation" } },
  "nav.back": { hotkey: "Alt+Shift+ArrowLeft", meta: { name: "Go back", group: "Navigation" } },
  "nav.forward": { hotkey: "Alt+Shift+ArrowRight", meta: { name: "Go forward", group: "Navigation" } },
  "help.shortcuts": {
    hotkey: "?",
    options: { requireReset: true },
    meta: { name: "Keyboard shortcuts", description: "Show this list", group: "General" },
  },
  "theme.toggle": {
    hotkey: "Alt+Shift+L",
    options: { requireReset: true },
    meta: { name: "Toggle light and dark theme", group: "General" },
  },
} as const satisfies Record<string, AppHotkeyInput>;
