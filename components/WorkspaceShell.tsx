"use client";

import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";

import { useMutation, useQuery, useConvexAuth } from "convex/react";
import { usePreloadedAuthQuery } from "@convex-dev/better-auth/nextjs/client";
import { HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";

import { useWorkspaceNavigation } from "@/providers/workspace-navigation";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Sidebar } from "@/components/Sidebar";
import { SidebarDrawer } from "@/components/SidebarDrawer";
import { MobileNav } from "@/components/MobileNav";
import { appHotkeys } from "@/lib/hotkeys";
import { cacheCatalog } from "@/lib/offline-notes";
import { useNotesData } from "@/providers/notes-provider";
import { useNoteSummaries } from "@/lib/use-notes-queries";
import { useCreateNote } from "@/lib/use-create-note";
import { useNotesViewMode } from "@/lib/use-notes-view-mode";

const QuickSwitcher = dynamic(() => import("@/components/QuickSwitcher").then((module) => module.QuickSwitcher));
const EMPTY: never[] = [];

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
    if (window.indexedDB && account?._id === owner && !account.banned)
      void cacheCatalog(owner, notes).catch(console.error);
  }, [owner, account, notes]);
  const canvases = usePreloadedAuthQuery(data.preloadedCanvases) ?? EMPTY;
  const [viewMode, setViewMode] = useNotesViewMode();
  const [sidebarPath, setSidebarPath] = useState<string | null>(null);
  const [showQuickSwitcher, setShowQuickSwitcher] = useState(false);
  const { registerSearch } = useWorkspaceNavigation();
  useEffect(() => registerSearch(() => setShowQuickSwitcher(true)), [registerSearch]);
  useHotkey(appHotkeys["nav.search"], () => setShowQuickSwitcher((open) => !open), {
    // The switcher's list uses Ctrl+K to move up and prevents it; the same press still closes it.
    ignoreDefaultPrevented: false,
  });

  const showSidebarMobile = sidebarPath === pathname;
  // The canvas editor needs every swipe for drawing.
  const swipeable = pathname.startsWith("/notes") || pathname === "/canvas";

  const selectedNoteId =
    pathname === "/notes" && viewMode === "list"
      ? (notes[0]?._id ?? null)
      : (notes.find((note) => pathname === `/notes/${note._id}`)?._id ?? null);
  const selectedCanvasId = canvases.find((canvas) => pathname === `/canvas/${canvas._id}`)?._id ?? null;
  const { createNote, creating: creatingNote } = useCreateNote(closePanels);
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

  function openTrash() {
    setSidebarPath(null);
    router.push("/trash");
  }

  function changeViewMode(mode: "list" | "grid") {
    setViewMode(mode);
    closePanels();
    if (mode === "grid" || pathname.startsWith("/canvas")) router.push("/notes");
  }

  useHotkey(appHotkeys["note.new"], () => void createNote());
  useHotkey(
    appHotkeys["note.togglePin"],
    () => {
      if (selectedNoteId) void togglePin({ id: selectedNoteId });
    },
    { enabled: selectedNoteId !== null },
  );

  return (
    <>
      <SidebarDrawer
        open={showSidebarMobile}
        onOpenChange={(open) => setSidebarPath(open ? pathname : null)}
        swipeable={swipeable}
        label="Sidebar"
        sidebar={
          <Sidebar
            {...data}
            selectedNoteId={selectedNoteId}
            selectedCanvasId={selectedCanvasId}
            onSelectNote={selectNote}
            onCreateNote={() => void createNote()}
            creatingNote={creatingNote}
            onNavigate={closePanels}
            onOpenTrash={openTrash}
            viewMode={viewMode}
            onViewModeChange={changeViewMode}
          />
        }
      >
        {children}
        {pathname.startsWith("/notes") && (
          <MobileNav
            onToggleSidebar={() => setSidebarPath(showSidebarMobile ? null : pathname)}
            onNewNote={() => void createNote()}
            creatingNote={creatingNote}
            onOpenTrash={openTrash}
            onOpenSearch={() => setShowQuickSwitcher(true)}
            onOpenCanvas={() => {
              closePanels();
              router.push("/canvas");
            }}
          />
        )}
      </SidebarDrawer>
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
    </>
  );
}
