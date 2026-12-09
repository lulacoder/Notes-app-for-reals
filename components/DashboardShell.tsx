"use client";

import { useState, type ReactNode } from "react";
import type { Preloaded } from "convex/react";
import { usePreloadedAuthQuery } from "@convex-dev/better-auth/nextjs/client";

import { api } from "@/convex/_generated/api";
import { GlobalHotkeys } from "@/components/GlobalHotkeys";
import { Header } from "@/components/Header";
import { KeyboardShortcutsDialog } from "@/components/KeyboardShortcuts";

interface DashboardShellProps {
  children: ReactNode;
  syncStatus?: ReactNode;
  preloadedCurrentUser: Preloaded<typeof api.auth.getCurrentUser>;
}

export function DashboardShell({ children, preloadedCurrentUser, syncStatus }: DashboardShellProps) {
  const [signingOut, setSigningOut] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const currentUser = usePreloadedAuthQuery(preloadedCurrentUser);
  const isAdmin = currentUser?.role === "admin";

  return (
    <div className="h-dvh flex flex-col overflow-hidden">
      <Header
        preloadedCurrentUser={preloadedCurrentUser}
        signingOut={signingOut}
        setSigningOut={setSigningOut}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />
      {!signingOut && syncStatus}
      {!signingOut && <GlobalHotkeys isAdmin={isAdmin} onOpenShortcuts={() => setShortcutsOpen(true)} />}
      <main
        className="flex-1 flex min-h-0 overflow-hidden"
        style={{ display: signingOut ? "none" : undefined }}
      >
        {children}
      </main>
      {signingOut && (
        <div className="flex flex-1 items-center justify-center text-muted-foreground" role="status">
          Signing out...
        </div>
      )}
      <KeyboardShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} isAdmin={isAdmin} />
    </div>
  );
}
