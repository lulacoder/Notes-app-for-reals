import type { AppHotkeyInput } from "@tanstack/react-hotkeys";

// Board shortcuts (group "Boards"). Add entries here; index.ts merges them into the catalog.
export const KANBAN_HOTKEYS = {} as const satisfies Record<string, AppHotkeyInput>;
