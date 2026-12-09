import { HotkeysProvider } from "@tanstack/react-hotkeys";

// Turns on the board shortcuts (scope "kanban", see lib/hotkeys/kanban.ts) while a board page is open.
export default function KanbanLayout({ children }: { children: React.ReactNode }) {
  return <HotkeysProvider scope="kanban">{children}</HotkeysProvider>;
}
