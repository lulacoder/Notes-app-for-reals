"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { usePreloadedAuthQuery } from "@convex-dev/better-auth/nextjs/client";
import { useMutation, type Preloaded } from "convex/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { ArrowLeft, LayoutDashboard, PanelLeftOpen, Plus } from "lucide-react";

import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { KanbanBoard } from "@/components/kanban/KanbanBoard";
import { BoardSidebar } from "@/components/kanban/BoardSidebar";
import { CreateWorkspaceDialog } from "@/components/CreateWorkspaceDialog";
import { SidebarDrawer } from "@/components/SidebarDrawer";
import { Button } from "@/components/ui/button";
import { WorkspaceEmptyState } from "@/components/WorkspaceEmptyState";
import { appHotkeys } from "@/lib/hotkeys";
import { useShownBoard } from "@/lib/open-document";

interface KanbanPageClientProps {
  preloadedBoards: Preloaded<typeof api.kanban.listBoards>;
  preloadedTags: Preloaded<typeof api.tags.listTags>;
  initialBoardData: {
    boardId: Id<"kanbanBoards">;
    columns: Doc<"kanbanColumns">[];
    cards: Doc<"kanbanCards">[];
  } | null;
}

export function KanbanPageClient({ preloadedBoards, preloadedTags, initialBoardData }: KanbanPageClientProps) {
  const boards = usePreloadedAuthQuery(preloadedBoards) ?? [];
  const tags = usePreloadedAuthQuery(preloadedTags) ?? [];
  const params = useSearchParams();
  const boardParam = params.get("board");
  const cardParam = params.get("card");
  const selected = boards.find((board) => board._id === boardParam) ?? boards[0];
  useShownBoard(selected?._id ?? null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const createBoard = useMutation(api.kanban.createBoard);
  const newBoardRef = useRef<HTMLButtonElement>(null);
  function select(id: Id<"kanbanBoards">) {
    window.history.pushState(null, "", `/kanban?board=${id}`);
    setDrawerOpen(false);
  }
  async function create(title: string) {
    const id = await createBoard({ title });
    select(id);
  }
  function toggleSidebar() {
    if (window.matchMedia("(max-width: 767px)").matches) setDrawerOpen(true);
    else setCollapsed((value) => !value);
  }
  function selectAdjacent(step: number) {
    const index = boards.findIndex((board) => board._id === selected?._id);
    const next = boards[(index + step + boards.length) % boards.length];
    if (next) select(next._id);
  }

  useHotkey(appHotkeys["board.new"], () => {
    // The board list holds the New board dialog, so show the list first when it's collapsed.
    if (collapsed) flushSync(() => setCollapsed(false));
    newBoardRef.current?.click();
  });
  useHotkey(appHotkeys["board.next"], () => selectAdjacent(1), { enabled: boards.length > 1 });
  useHotkey(appHotkeys["board.prev"], () => selectAdjacent(-1), { enabled: boards.length > 1 });
  useHotkey(appHotkeys["board.toggleList"], toggleSidebar);

  return (
    <SidebarDrawer
      open={drawerOpen}
      onOpenChange={setDrawerOpen}
      swipeable
      label="Your boards"
      collapsed={collapsed}
      sidebarClassName="md:border-r"
      hotkeysScope="kanban-boards-drawer"
      sidebar={
        <BoardSidebar
          boards={boards}
          selectedBoardId={selected?._id ?? null}
          onSelectBoard={select}
          onCreateBoard={create}
          newBoardButtonRef={newBoardRef}
        />
      }
    >
      {selected ? (
        <KanbanBoard
          key={selected._id}
          board={selected}
          tags={tags}
          linkedCard={
            cardParam && selected._id === boardParam
              ? {
                  id: cardParam,
                  dismiss: () => window.history.replaceState(null, "", `/kanban?board=${selected._id}`),
                }
              : undefined
          }
          initialColumns={initialBoardData?.boardId === selected._id ? initialBoardData.columns : undefined}
          initialCards={initialBoardData?.boardId === selected._id ? initialBoardData.cards : undefined}
          onToggleSidebar={toggleSidebar}
          sidebarOpen={!collapsed}
        />
      ) : (
        <>
          <div className="flex items-center gap-2 border-b p-3">
            <Button asChild variant="ghost" size="sm">
              <Link href="/notes">
                <ArrowLeft size={15} />
                Back to notes
              </Link>
            </Button>
            <Button variant="ghost" size="sm" className="md:hidden" onClick={() => setDrawerOpen(true)}>
              <PanelLeftOpen size={15} />
              Boards
            </Button>
          </div>
          <WorkspaceEmptyState
            className="flex-1"
            icon={<LayoutDashboard size={34} />}
            headingAs="h1"
            title="Make room for a plan."
            description="Give your tasks a home. Start a board, add a few next steps, and move them forward."
          >
            <CreateWorkspaceDialog kind="board" onCreate={create}>
              <Button>
                <Plus size={16} />
                Create your first board
              </Button>
            </CreateWorkspaceDialog>
          </WorkspaceEmptyState>
        </>
      )}
    </SidebarDrawer>
  );
}
