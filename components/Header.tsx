"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

import { usePreloadedAuthQuery } from "@convex-dev/better-auth/nextjs/client";
import { useConvexAuth, type Preloaded } from "convex/react";
import { useAppHotkeys, useFormatForDisplay } from "@tanstack/react-hotkeys";
import { LogOut, Keyboard, Download, ShieldCheck, Sparkles, Trash2, UserRound } from "lucide-react";

import { api } from "@/convex/_generated/api";
import { clearOfflineAccount, listDrafts, offlineOwner, setOfflineOwner } from "@/lib/offline-notes";
import { signOut } from "@/lib/auth-client";
import { getAuthHref, replaceAuthLocation } from "@/lib/auth-redirects";
import { useToast } from "@/components/ui/toast-notification";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ThemeToggle } from "@/components/ThemeToggle";
import { usePWAInstall } from "@/components/MobileNav";
import { Brand } from "@/components/marketing/Brand";
import { cn } from "@/lib/utils";
import { useWorkspaceNavigation } from "@/providers/workspace-navigation";
import styles from "./Header.module.css";

interface HeaderProps {
  onOpenSearch?: () => void;
  onOpenShortcuts?: () => void;
  /** Left out while the assistant is unavailable. */
  onToggleAssistant?: () => void;
  preloadedCurrentUser: Preloaded<typeof api.auth.getCurrentUser>;
  signingOut: boolean;
  setSigningOut: (signingOut: boolean) => void;
}

export function Header({
  onOpenSearch,
  onOpenShortcuts,
  onToggleAssistant,
  preloadedCurrentUser,
  signingOut,
  setSigningOut,
}: HeaderProps) {
  const formatForDisplay = useFormatForDisplay();
  const searchHotkey = useAppHotkeys()["nav.search"].hotkey;
  const currentUser = usePreloadedAuthQuery(preloadedCurrentUser);
  const router = useRouter();
  const pathname = usePathname();
  const isAdminPage = pathname === "/admin";
  const { openSearch } = useWorkspaceNavigation();
  const search = onOpenSearch ?? openSearch;
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { error: showError } = useToast();
  const navigating = useRef(false);
  const [unsyncedNotes, setUnsyncedNotes] = useState(0);
  const { isInstallable, install } = usePWAInstall();

  useEffect(() => {
    if (navigating.current || isLoading || signingOut) return;
    if (!isAuthenticated || currentUser === null || currentUser?.banned) {
      if (!navigator.onLine) return;
      navigating.current = true;
      const owner = offlineOwner();
      setOfflineOwner(null);
      const returnTo = window.location.pathname + window.location.search + window.location.hash;
      const href = getAuthHref("login", returnTo, currentUser?.banned ? "banned" : "expired");
      const banned = currentUser?.banned;
      // Keep unsynced drafts so they can still sync after signing back in.
      void forgetOfflineNotes(owner, true).finally(() => {
        // Clear a suspended account's cookie before showing the sign-in form.
        if (banned) {
          void signOut()
            .catch(() => {})
            .finally(() => replaceAuthLocation(href));
        } else {
          replaceAuthLocation(href);
        }
      });
    }
  }, [currentUser, isLoading, isAuthenticated, signingOut]);

  const handleSignOut = async (discardUnsynced = false) => {
    if (navigating.current) return;
    const owner = offlineOwner();
    if (!discardUnsynced && owner && window.indexedDB) {
      const drafts = await listDrafts(owner).catch(() => []);
      const notes = new Set(drafts.map((draft) => draft.id)).size;
      if (notes > 0) {
        setUnsyncedNotes(notes);
        return;
      }
    }
    navigating.current = true;
    setSigningOut(true);
    try {
      const result = await signOut();
      if (result.error) throw new Error(result.error.message || "Please try again.");
      // Discard private route caches and keep expiry from racing manual sign-out.
      await forgetOfflineNotes(owner, false);
      setOfflineOwner(null);
      replaceAuthLocation("/");
    } catch (error) {
      console.error("Could not sign out", error);
      navigating.current = false;
      setSigningOut(false);
      showError("Could not sign out", error instanceof Error ? error.message : "Please try again.");
    }
  };

  const userEmail = currentUser?.email || "";
  const userName = currentUser?.name || "";
  const userInitial = (userName || userEmail).charAt(0).toUpperCase() || "U";

  return (
    <header
      className={cn(
        "sticky top-0 z-10 border-b",
        isAdminPage
          ? "border-border bg-card"
          : "border-border/40 bg-background touch-pan-y touch-pinch-zoom md:bg-background/80 md:backdrop-blur-md",
      )}
    >
      <div
        className={cn(
          "flex items-center justify-between gap-2 px-3 sm:px-4",
          isAdminPage ? "h-16 sm:px-6 lg:px-8" : "h-14",
        )}
      >
        <div className="flex items-center gap-5">
          <Link
            href="/notes"
            aria-label="Noteworthy, back to notes"
            className="-ml-2 flex h-10 min-w-10 shrink-0 items-center justify-center sm:ml-0 [&>span>span]:hidden sm:[&>span>span]:inline"
          >
            <Brand />
          </Link>
          {isAdminPage && <span className="hidden border-l pl-5 text-sm text-muted-foreground sm:inline">Admin</span>}
        </div>
        <nav
          aria-label={isAdminPage ? "Administration" : "Workspace"}
          className={cn(
            "flex items-center gap-1 text-[13px] sm:text-sm",
            isAdminPage ? "h-full" : "rounded-xl bg-muted/50 p-0.5 sm:rounded-lg sm:p-1",
          )}
        >
          {isAdminPage ? (
            <>
              <a
                href="#admin-users"
                className="flex h-full items-center border-b-2 border-primary px-3 font-medium text-foreground sm:px-5"
              >
                Users
              </a>
              <a
                href="#admin-deployment"
                className="flex h-full items-center border-b-2 border-transparent px-3 text-muted-foreground hover:text-foreground sm:px-5"
              >
                Deployment
              </a>
            </>
          ) : (
            [
              { href: "/notes", label: "Notes" },
              { href: "/canvas", label: "Canvas" },
              { href: "/kanban", label: "Boards" },
            ].map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={pathname.startsWith(item.href) ? "page" : undefined}
                className={cn(
                  "flex h-9 items-center rounded-md px-3 transition-colors sm:h-8 sm:px-4",
                  pathname.startsWith(item.href)
                    ? "bg-background text-primary shadow-sm font-medium"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </Link>
            ))
          )}
        </nav>

        {currentUser && (
          <div className="flex items-center gap-2">
            {/* Quick search button */}
            {search && !isAdminPage && (
              <Button
                variant="outline"
                size="sm"
                className="hidden sm:flex items-center gap-2 text-muted-foreground"
                onClick={search}
                aria-label="Search notes and canvases"
              >
                <span>{searchHotkey ? formatForDisplay(searchHotkey) : "Search"}</span>
              </Button>
            )}

            {onToggleAssistant && !isAdminPage && (
              <Button
                variant="outline"
                size="sm"
                className="hidden sm:flex"
                aria-label="Open or close the assistant"
                onClick={onToggleAssistant}
              >
                <Sparkles className="text-primary" />
                Ask
              </Button>
            )}

            {/* Keyboard shortcuts */}
            {onOpenShortcuts && !isAdminPage && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 hidden sm:flex"
                aria-label="Keyboard shortcuts"
                onClick={onOpenShortcuts}
              >
                <Keyboard className="h-4 w-4" />
              </Button>
            )}

            {/* Theme toggle */}
            <ThemeToggle />

            {/* User menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="sm"
                  aria-label={`Account menu for ${userName || userEmail}`}
                  className={cn("gap-2", styles.accountTrigger)}
                >
                  <Avatar className="h-7 w-7">
                    <AvatarFallback className="bg-primary/10 text-primary text-xs">{userInitial}</AvatarFallback>
                  </Avatar>
                  <span
                    className={cn("hidden max-w-[150px] truncate text-sm", isAdminPage ? "lg:inline" : "sm:inline")}
                  >
                    {userName || userEmail}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className={cn(
                  "w-56 border-border/60 shadow-sm data-[state=open]:animate-none data-[state=closed]:animate-none",
                  styles.accountMenu,
                )}
              >
                <div className="px-2 py-1.5">
                  <p className="text-sm font-medium">{userName || "User"}</p>
                  <p className="text-xs text-muted-foreground truncate">{userEmail}</p>
                </div>
                <DropdownMenuSeparator />
                {onToggleAssistant && (
                  <DropdownMenuItem className="sm:hidden" onSelect={onToggleAssistant}>
                    <Sparkles className="mr-2 h-4 w-4" />
                    Ask the assistant
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem asChild>
                  <Link href="/account">
                    <UserRound className="mr-2 h-4 w-4" />
                    Account and sign-in
                  </Link>
                </DropdownMenuItem>
                {currentUser?.role === "admin" && (
                  <DropdownMenuItem onClick={() => router.push("/admin")}>
                    <ShieldCheck className="mr-2 h-4 w-4 text-primary" />
                    Admin Panel
                  </DropdownMenuItem>
                )}
                {isInstallable && (
                  <DropdownMenuItem onClick={install}>
                    <Download className="mr-2 h-4 w-4" />
                    Install App
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem asChild>
                  <Link href="/trash">
                    <Trash2 className="mr-2 h-4 w-4" />
                    Recently deleted
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                  className="text-destructive"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  {signingOut ? "Signing out..." : "Sign out"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>
      <AlertDialog
        open={unsyncedNotes > 0}
        onOpenChange={(open) => {
          if (!open) setUnsyncedNotes(0);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out and delete unsynced changes?</AlertDialogTitle>
            <AlertDialogDescription>
              {unsyncedNotes === 1 ? "1 note has" : `${unsyncedNotes} notes have`} changes saved only on this device.
              Signing out deletes them. Stay signed in and reconnect to sync them first.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Stay signed in</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setUnsyncedNotes(0);
                void handleSignOut(true);
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Sign out anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </header>
  );
}

async function forgetOfflineNotes(owner: string | null, keepDrafts: boolean) {
  if (!owner || !window.indexedDB) return;
  await clearOfflineAccount(owner, { keepDrafts }).catch(console.error);
}
