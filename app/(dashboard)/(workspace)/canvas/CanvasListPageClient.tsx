"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { usePreloadedAuthQuery } from "@convex-dev/better-auth/nextjs/client";
import { useMutation } from "convex/react";
import { HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";
import { Layers, Plus, Search, Trash2 } from "lucide-react";

import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CanvasCard } from "@/components/CanvasCard";
import { CreateWorkspaceDialog } from "@/components/CreateWorkspaceDialog";
import { WorkspaceEmptyState } from "@/components/WorkspaceEmptyState";
import { appHotkeys } from "@/lib/hotkeys";
import { useNotesData } from "@/providers/notes-provider";

const EMPTY: never[] = [];

export function CanvasListPageClient() {
  // Its shortcuts win over the workspace's, so "new" makes a canvas here.
  return (
    <HotkeysProvider scope="canvas-list">
      <CanvasList />
    </HotkeysProvider>
  );
}

function CanvasList() {
  const router = useRouter();
  const newCanvasButton = useRef<HTMLButtonElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  // The workspace already has every title. Thumbnails load as they scroll into view.
  const { preloadedCanvases } = useNotesData();
  const canvases = usePreloadedAuthQuery(preloadedCanvases) ?? EMPTY;
  const createCanvas = useMutation(api.canvases.createCanvas);

  async function handleCreateCanvas(title: string) {
    const canvasId = await createCanvas({ title });
    router.push(`/canvas/${canvasId}`);
  }

  // The create dialog keeps its own state, so open it the way a click does. While it is open
  // it owns the keyboard, so this doesn't fire again.
  useHotkey(appHotkeys["canvas.new"], () => newCanvasButton.current?.click());
  useHotkey(appHotkeys["canvas.search"], () => searchField.current?.focus(), {
    enabled: canvases.length > 0,
  });

  // Pinned canvases already come first.
  const query = searchQuery.trim().toLowerCase();
  const matches = canvases.filter((canvas) => canvas.title.toLowerCase().includes(query));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-background">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8 sm:py-8">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="mr-auto text-2xl font-semibold">Canvases</h1>
          {canvases.length > 0 && (
            <div className="relative order-last w-full sm:order-none sm:w-64">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchField}
                aria-label="Search canvases"
                placeholder="Search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                className="rounded-xl pl-9"
              />
            </div>
          )}
          <Button variant="ghost" size="icon" asChild>
            <Link href="/trash" aria-label="Recently deleted" title="Recently deleted">
              <Trash2 />
            </Link>
          </Button>
          <CreateWorkspaceDialog kind="canvas" onCreate={handleCreateCanvas}>
            <Button ref={newCanvasButton} className="rounded-xl">
              <Plus />
              New Canvas
            </Button>
          </CreateWorkspaceDialog>
        </div>

        {matches.length > 0 ? (
          <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-5">
            {matches.map((canvas) => (
              <CanvasCard key={canvas._id} canvas={canvas} />
            ))}
          </div>
        ) : (
          <WorkspaceEmptyState
            className="mt-10"
            icon={<Layers size={34} />}
            title={canvases.length > 0 ? "No canvases found" : "Make room for ideas."}
            description={
              canvases.length > 0
                ? "Try a different search term."
                : "Create a canvas to draw, organize notes, and visualize ideas."
            }
          >
            {canvases.length === 0 && (
              <CreateWorkspaceDialog kind="canvas" onCreate={handleCreateCanvas}>
                <Button className="rounded-xl">
                  <Plus />
                  Create Canvas
                </Button>
              </CreateWorkspaceDialog>
            )}
          </WorkspaceEmptyState>
        )}
      </div>
    </div>
  );
}
