"use client";

import { useCallback, useState, type ReactNode } from "react";
import type { Preloaded } from "convex/react";
import { usePreloadedAuthQuery } from "@convex-dev/better-auth/nextjs/client";

import { api } from "@/convex/_generated/api";
import { GlobalHotkeys } from "@/components/GlobalHotkeys";
import { Header } from "@/components/Header";
import { KeyboardShortcutsDialog, KeyboardShortcutsOpenerProvider } from "@/components/KeyboardShortcuts";

interface DashboardShellProps {
  children: ReactNode;
  syncStatus?: ReactNode;
  preloadedCurrentUser: Preloaded<typeof api.auth.getCurrentUser>;
}

export function DashboardShell({ children, preloadedCurrentUser, syncStatus }: DashboardShellProps) {
  const [signingOut, setSigningOut] = useState(false);
  // `null` while closed; pages such as Account open it straight into Customize mode.
  const [shortcutsMode, setShortcutsMode] = useState<"view" | "customize" | null>(null);
  const openShortcuts = useCallback(() => setShortcutsMode("view"), []);
  const openShortcutsFromPage = useCallback(
    (options?: { customize?: boolean }) => setShortcutsMode(options?.customize ? "customize" : "view"),
    [],
  );
  const currentUser = usePreloadedAuthQuery(preloadedCurrentUser);
  const isAdmin = currentUser?.role === "admin";

  return (
    <div className="h-dvh flex flex-col overflow-hidden">
      <Header
        preloadedCurrentUser={preloadedCurrentUser}
        signingOut={signingOut}
        setSigningOut={setSigningOut}
        onOpenShortcuts={openShortcuts}
      />
      {!signingOut && syncStatus}
      {!signingOut && <GlobalHotkeys isAdmin={isAdmin} onOpenShortcuts={openShortcuts} />}
      <main
        className="flex-1 flex min-h-0 overflow-hidden"
        style={{ display: signingOut ? "none" : undefined }}
      >
        <KeyboardShortcutsOpenerProvider open={openShortcutsFromPage}>{children}</KeyboardShortcutsOpenerProvider>
      </main>
      {signingOut && (
        <div className="flex flex-1 items-center justify-center text-muted-foreground" role="status">
          Signing out...
        </div>
      )}
      <KeyboardShortcutsDialog
        open={shortcutsMode !== null}
        onOpenChange={(open) => { if (!open) setShortcutsMode(null); }}
        customize={shortcutsMode === "customize"}
        isAdmin={isAdmin}
      />
    </div>
  );
}
