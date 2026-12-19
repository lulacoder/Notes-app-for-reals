import { defineAppHotkeys } from "@tanstack/react-hotkeys";

import { ADMIN_HOTKEYS } from "./admin";
import { CANVAS_HOTKEYS } from "./canvas";
import { GLOBAL_HOTKEYS } from "./global";
import { KANBAN_HOTKEYS } from "./kanban";
import { NOTES_HOTKEYS } from "./notes";

/**
 * Every keyboard shortcut in the app. Each area declares its own entries in its file;
 * the cheat sheet lists them in this order, grouped by `meta.group`.
 */
export const appHotkeys = defineAppHotkeys({
  ...GLOBAL_HOTKEYS,
  ...NOTES_HOTKEYS,
  ...CANVAS_HOTKEYS,
  ...KANBAN_HOTKEYS,
  ...ADMIN_HOTKEYS,
});

declare module "@tanstack/react-hotkeys" {
  interface Register {
    appHotkeys: typeof appHotkeys;
  }
}

/** Shortcuts only admins can use; other users don't see them in the cheat sheet. */
export const ADMIN_HOTKEY_IDS: ReadonlySet<string> = new Set([
  "nav.admin",
  "admin.search",
  "admin.createUser",
  "admin.nextUser",
  "admin.prevUser",
] satisfies Array<keyof typeof appHotkeys>);

// A spread keeps only the last of two entries with the same id, so reject that at compile time.
type Ids<T> = keyof T & string;
type DuplicateIds<Areas extends readonly unknown[], Seen extends string = never> = Areas extends readonly [
  infer Head,
  ...infer Rest,
]
  ? (Ids<Head> & Seen) | DuplicateIds<Rest, Seen | Ids<Head>>
  : never;
type AssertNoDuplicates<T extends never> = T;
export type DuplicateHotkeyIds = AssertNoDuplicates<
  DuplicateIds<
    [typeof GLOBAL_HOTKEYS, typeof NOTES_HOTKEYS, typeof CANVAS_HOTKEYS, typeof KANBAN_HOTKEYS, typeof ADMIN_HOTKEYS]
  >
>;
