import { HotkeysProvider } from "@tanstack/react-hotkeys";

// Turns on the admin shortcuts (scope "admin", see lib/hotkeys/admin.ts) while the admin panel is open.
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <HotkeysProvider scope="admin">{children}</HotkeysProvider>;
}
