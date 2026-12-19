import { Suspense } from "react";
import { headers } from "next/headers";
import { detectPlatform } from "@tanstack/react-hotkeys";
import { OfflineSync } from "@/components/OfflineSync";
import { DashboardShell } from "@/components/DashboardShell";
import { requireAppSession } from "@/lib/auth-session";
import { ConvexClientProvider } from "@/providers/convex-provider";
import { ToastProvider } from "@/components/ui/toast-notification";
import { DashboardSkeleton } from "@/components/DashboardSkeleton";
import { WorkspaceNavigationProvider } from "@/providers/workspace-navigation";
import { KeyboardShortcutsProvider } from "@/providers/hotkeys-provider";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <AuthenticatedDashboard>{children}</AuthenticatedDashboard>
    </Suspense>
  );
}

async function AuthenticatedDashboard({ children }: { children: React.ReactNode }) {
  const { token, user, preloadedCurrentUser } = await requireAppSession();
  // Shortcut labels render on the server, so they need the user's platform (⌘ or Ctrl).
  const platform = detectPlatform((await headers()).get("user-agent"));

  return (
    <ConvexClientProvider initialToken={token}>
      <ToastProvider>
        <KeyboardShortcutsProvider platform={platform}>
          <WorkspaceNavigationProvider>
            <DashboardShell
              preloadedCurrentUser={preloadedCurrentUser}
              syncStatus={<OfflineSync key={user._id} owner={user._id} />}
            >
              {children}
            </DashboardShell>
          </WorkspaceNavigationProvider>
        </KeyboardShortcutsProvider>
      </ToastProvider>
    </ConvexClientProvider>
  );
}
