import type { AppHotkeyInput } from "@tanstack/react-hotkeys";

// Admin panel shortcuts (group "Admin"), active while the "admin" scope is mounted (see app/(dashboard)/admin/layout.tsx).
// Ids are a storage contract: saved custom bindings are keyed by id.
export const ADMIN_HOTKEYS = {
  "admin.search": {
    hotkey: "/",
    scope: "admin",
    meta: { name: "Search users", group: "Admin" },
  },
  "admin.createUser": {
    hotkey: "Alt+Shift+N",
    scope: "admin",
    options: { requireReset: true },
    meta: { name: "Create user", group: "Admin" },
  },
  "admin.nextUser": {
    hotkey: "Alt+Shift+ArrowDown",
    scope: "admin",
    options: { requireReset: true },
    meta: { name: "Next user", description: "Shows the next account's details", group: "Admin" },
  },
  "admin.prevUser": {
    hotkey: "Alt+Shift+ArrowUp",
    scope: "admin",
    options: { requireReset: true },
    meta: { name: "Previous user", description: "Shows the previous account's details", group: "Admin" },
  },
} as const satisfies Record<string, AppHotkeyInput>;
