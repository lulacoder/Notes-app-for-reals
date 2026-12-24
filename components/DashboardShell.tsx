"use client";

import { useCallback, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useConvexAuth, useQuery, type Preloaded } from "convex/react";
import { usePreloadedAuthQuery } from "@convex-dev/better-auth/nextjs/client";

import { api } from "@/convex/_generated/api";
import { GlobalHotkeys } from "@/components/GlobalHotkeys";
import { Header } from "@/components/Header";
import { KeyboardShortcutsDialog, KeyboardShortcutsOpenerProvider } from "@/components/KeyboardShortcuts";

const AssistantPanel = dynamic(
  () => import("@/components/assistant/AssistantPanel").then((module) => module.AssistantPanel),
  { ssr: false },
);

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
  const { isAuthenticated } = useConvexAuth();
  const assistant = useQuery(api.ai.status, isAuthenticated && !signingOut ? {} : "skip");
  const [assistantOpen, setAssistantOpen] = useState(false);
  // Kept here so the conversation is still there after closing the panel or changing pages.
  const [threadId, setThreadId] = useState<string | null>(null);
  const toggleAssistant =
    assistant && (assistant.free || assistant.canAddKey) ? () => setAssistantOpen((open) => !open) : undefined;

  return (
    <div className="h-dvh flex flex-col overflow-hidden">
      <Header
        preloadedCurrentUser={preloadedCurrentUser}
        signingOut={signingOut}
        setSigningOut={setSigningOut}
        onOpenShortcuts={openShortcuts}
        onToggleAssistant={toggleAssistant}
      />
      {!signingOut && syncStatus}
      {!signingOut && (
        <GlobalHotkeys isAdmin={isAdmin} onOpenShortcuts={openShortcuts} onToggleAssistant={toggleAssistant} />
      )}
      <main className="flex-1 flex min-h-0 overflow-hidden" style={{ display: signingOut ? "none" : undefined }}>
        <KeyboardShortcutsOpenerProvider open={openShortcutsFromPage}>{children}</KeyboardShortcutsOpenerProvider>
        {assistantOpen && assistant && toggleAssistant && (
          <AssistantPanel
            status={assistant}
            threadId={threadId}
            onThreadChange={setThreadId}
            onClose={() => setAssistantOpen(false)}
          />
        )}
      </main>
      {signingOut && (
        <div className="flex flex-1 items-center justify-center text-muted-foreground" role="status">
          Signing out...
        </div>
      )}
      <KeyboardShortcutsDialog
        open={shortcutsMode !== null}
        onOpenChange={(open) => {
          if (!open) setShortcutsMode(null);
        }}
        customize={shortcutsMode === "customize"}
        isAdmin={isAdmin}
      />
    </div>
  );
}
