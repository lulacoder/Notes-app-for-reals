"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { X } from "lucide-react";

import { useMutation, useQuery, useConvexAuth } from "convex/react";
import { usePreloadedAuthQuery } from "@convex-dev/better-auth/nextjs/client";
import { HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";

import { useWorkspaceNavigation } from "@/providers/workspace-navigation";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Sidebar } from "@/components/Sidebar";
import { Brand } from "@/components/marketing/Brand";
import { MobileNav } from "@/components/MobileNav";
import { appHotkeys } from "@/lib/hotkeys";
import { cacheCatalog } from "@/lib/offline-notes";
import { useNotesData } from "@/providers/notes-provider";
import { useNoteSummaries } from "@/lib/use-notes-queries";
import { useNotesViewMode } from "@/lib/use-notes-view-mode";
import { useSidebarDrawer } from "@/lib/use-sidebar-drawer";

const QuickSwitcher = dynamic(() =>
  import("@/components/QuickSwitcher").then((module) => module.QuickSwitcher),
);
const EMPTY: never[] = [];

declare global {
  interface Window {
    CloseWatcher?: new () => { onclose: (() => void) | null; destroy: () => void };
  }
}

interface WorkspaceShellProps {
  children: ReactNode;
  owner: string;
}

export function WorkspaceShell(props: WorkspaceShellProps) {
  // Notes and canvas shortcuts declared with the "workspace" scope fire while this is mounted.
  return (
    <HotkeysProvider scope="workspace">
      <WorkspaceShellContent {...props} />
    </HotkeysProvider>
  );
}

function WorkspaceShellContent({ children, owner }: WorkspaceShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const data = useNotesData();
  const { isAuthenticated } = useConvexAuth();
  const account = useQuery(api.auth.getCurrentUser, isAuthenticated ? {} : "skip");
  const notes = useNoteSummaries(data.preloadedNotes);
  useEffect(() => {
    if (window.indexedDB && account?._id === owner && !account.banned) void cacheCatalog(owner, notes).catch(console.error);
  }, [owner, account, notes]);
  const canvases = usePreloadedAuthQuery(data.preloadedCanvases) ?? EMPTY;
  const [viewMode, setViewMode] = useNotesViewMode();
  const [sidebarPath, setSidebarPath] = useState<string | null>(null);
  const [showQuickSwitcher, setShowQuickSwitcher] = useState(false);
  const { registerSearch } = useWorkspaceNavigation();
  useEffect(
    () => registerSearch(() => setShowQuickSwitcher(true)),
    [registerSearch],
  );
  useHotkey(appHotkeys["nav.search"], () => setShowQuickSwitcher((open) => !open), {
    // The switcher's list uses Ctrl+K to move up and prevents it; the same press still closes it.
    ignoreDefaultPrevented: false,
  });

  const showSidebarMobile = sidebarPath === pathname;
  // The canvas editor needs every swipe for drawing.
  const swipeable = pathname.startsWith("/notes") || pathname === "/canvas";
  const { drawerRef, backdropRef, isMobile } = useSidebarDrawer({
    open: showSidebarMobile,
    swipeable,
    onOpenChange: (open) => setSidebarPath(open ? pathname : null),
  });
  const drawerOpen = isMobile && showSidebarMobile;

  // Targeted at the drawer, which holds focus while open, so Escape isn't left to its dialog role.
  useHotkey("Escape", () => setSidebarPath(null), {
    enabled: drawerOpen,
    target: drawerRef,
    // Menus opened from the drawer handle their own Escape.
    ignoreDefaultPrevented: true,
    meta: { name: "Close sidebar" },
  });

  useEffect(() => {
    if (!drawerOpen || !window.CloseWatcher) return;
    // Lets Android's Back button, or a swipe in from the edge, close the drawer instead of leaving the page.
    const watcher = new window.CloseWatcher();
    watcher.onclose = () => setSidebarPath(null);
    return () => watcher.destroy();
  }, [drawerOpen]);

  useEffect(() => {
    if (!drawerOpen) return;
    const previous = document.activeElement;
    drawerRef.current?.focus({ preventScroll: true });
    return () => {
      if (!(previous instanceof HTMLElement)) return;
      // Going back to a text field would pop the phone's keyboard up again.
      const opensKeyboard = window.matchMedia("(pointer: coarse)").matches &&
        (previous.isContentEditable || previous.matches("input, textarea"));
      if (!opensKeyboard) previous.focus({ preventScroll: true });
    };
  }, [drawerOpen, drawerRef]);

  const selectedNoteId =
    pathname === "/notes" && viewMode === "list"
      ? (notes[0]?._id ?? null)
      : (notes.find((note) => pathname === `/notes/${note._id}`)?._id ?? null);
  const selectedCanvasId =
    canvases.find((canvas) => pathname === `/canvas/${canvas._id}`)?._id ??
    null;
  const createNote = useMutation(api.notes.createNote);
  const togglePin = useMutation(api.notes.togglePin);

  function closePanels() {
    setSidebarPath(null);
  }

  function selectNote(id: Id<"notes">) {
    closePanels();
    router.push(`/notes/${id}`, { scroll: false });
  }

  function selectCanvas(id: Id<"canvases">) {
    closePanels();
    router.push(`/canvas/${id}`, { scroll: false });
  }

  async function newNote() {
    const id = await createNote({});
    selectNote(id);
  }

  function openTrash() {
    setSidebarPath(null);
    router.push("/trash");
  }

  function changeViewMode(mode: "list" | "grid") {
    setViewMode(mode);
    closePanels();
    if (mode === "grid" || pathname.startsWith("/canvas"))
      router.push("/notes");
  }

  function adjacentNote(direction: number) {
    if (notes.length === 0) return;
    const index = notes.findIndex((note) => note._id === selectedNoteId);
    const next = (index + direction + notes.length) % notes.length;
    selectNote(notes[next]._id);
  }

  const onNotesPage = pathname.startsWith("/notes");
  useHotkey(appHotkeys["note.new"], () => void newNote());
  useHotkey(
    appHotkeys["note.togglePin"],
    () => {
      if (selectedNoteId) void togglePin({ id: selectedNoteId });
    },
    { enabled: selectedNoteId !== null },
  );
  useHotkey(appHotkeys["note.next"], () => adjacentNote(1), { enabled: onNotesPage });
  useHotkey(appHotkeys["note.prev"], () => adjacentNote(-1), { enabled: onNotesPage });

  return (
    <div
      data-sidebar-swipe={swipeable || undefined}
      className="flex flex-1 min-w-0 min-h-0 overflow-hidden relative h-full"
    >
      <div
        ref={drawerRef}
        data-mobile-sidebar
        tabIndex={-1}
        inert={isMobile && !drawerOpen}
        role={drawerOpen ? "dialog" : undefined}
        aria-modal={drawerOpen || undefined}
        aria-label={drawerOpen ? "Sidebar" : undefined}
        className="mobile-sidebar fixed inset-y-0 left-0 z-40 flex w-[min(20rem,86vw)] shrink-0 flex-col rounded-r-2xl bg-sidebar pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-[4px_0_24px_rgb(0_0_0/0.16)] outline-none focus-visible:ring-0! md:relative md:z-30 md:h-full md:min-h-0 md:w-auto md:rounded-none md:p-0 md:shadow-none"
      >
        <div className="flex h-14 shrink-0 items-center justify-between pl-4 pr-2 md:hidden">
          <Brand />
          <button
            type="button"
            aria-label="Close sidebar"
            onClick={closePanels}
            className="flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-accent"
          >
            <X className="size-5" />
          </button>
        </div>
        <Sidebar
          {...data}
          selectedNoteId={selectedNoteId}
          selectedCanvasId={selectedCanvasId}
          onSelectNote={selectNote}
          onNavigate={closePanels}
          onOpenTrash={openTrash}
          viewMode={viewMode}
          onViewModeChange={changeViewMode}
        />
      </div>
      <button
        ref={backdropRef}
        type="button"
        aria-label="Close sidebar"
        aria-hidden={!drawerOpen}
        tabIndex={-1}
        data-mobile-sidebar-backdrop
        className="mobile-sidebar-backdrop fixed inset-0 z-30 bg-black/50 md:hidden"
        onClick={closePanels}
      />
      <div inert={drawerOpen} className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {children}
        {pathname.startsWith("/notes") && (
          <MobileNav
            onToggleSidebar={() =>
              setSidebarPath(showSidebarMobile ? null : pathname)
            }
            onNewNote={newNote}
            onOpenTrash={openTrash}
            onOpenSearch={() => setShowQuickSwitcher(true)}
            onOpenCanvas={() => {
              closePanels();
              router.push("/canvas");
            }}
          />
        )}
      </div>
      <QuickSwitcher
        open={showQuickSwitcher}
        onOpenChange={setShowQuickSwitcher}
        onSelectNote={selectNote}
        onSelectCanvas={selectCanvas}
        onOpenTrash={openTrash}
        preloadedNotes={data.preloadedNotes}
        preloadedCanvases={data.preloadedCanvases}
        preloadedTags={data.preloadedTags}
      />
    </div>
  );
}
