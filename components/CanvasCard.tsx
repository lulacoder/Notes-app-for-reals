"use client";

import { useMutation } from "convex/react";
import { MoreHorizontal, Pin, Trash2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { CanvasPreview } from "@/components/CanvasPreview";
import { DocumentLink } from "@/components/DocumentLink";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useToast } from "@/components/ui/toast-notification";
import { getRelativeTime } from "@/lib/relative-time";
import { useUndoDelete } from "@/lib/use-undo-delete";

export function CanvasCard({
  canvas,
}: {
  canvas: {
    _id: Id<"canvases">;
    title: string;
    updatedAt: number;
    isPinned?: boolean;
  };
}) {
  const softDeleteCanvas = useMutation(api.canvases.softDeleteCanvas);
  const togglePin = useMutation(api.canvases.togglePin);
  const notifyDeleted = useUndoDelete();
  const { error } = useToast();

  async function handleDelete() {
    try {
      await softDeleteCanvas({ id: canvas._id });
      notifyDeleted("canvas", canvas._id);
    } catch (cause) {
      console.error("Failed to delete canvas:", cause);
      error("Could not delete canvas", "Please try again.");
    }
  }

  async function handleTogglePin() {
    try {
      await togglePin({ id: canvas._id });
    } catch (cause) {
      console.error("Failed to update canvas:", cause);
      error("Could not update canvas", "Please try again.");
    }
  }

  return (
    <div className="group relative rounded-2xl border bg-card transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-foreground/15 hover:shadow-lg motion-reduce:hover:translate-y-0">
      <DocumentLink kind="canvas" id={canvas._id} className="block rounded-2xl">
        <div className="aspect-[16/10] overflow-hidden rounded-t-[15px] border-b bg-[#fbfaf8] dark:bg-[#0d0e13]">
          <CanvasPreview canvasId={canvas._id} updatedAt={canvas.updatedAt} className="size-full" />
        </div>
        <div className="px-4 py-3">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <span className="truncate">{canvas.title || "Untitled canvas"}</span>
            {canvas.isPinned && <Pin aria-label="Pinned" className="size-3 shrink-0 fill-primary text-primary" />}
          </h3>
          <p className="mt-0.5 text-xs text-muted-foreground">{getRelativeTime(canvas.updatedAt)}</p>
        </div>
      </DocumentLink>
      <div className="absolute right-2 top-2 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 has-data-[state=open]:opacity-100">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="secondary"
              size="icon"
              className="h-8 w-8 rounded-lg shadow-sm"
              aria-label={`Options for ${canvas.title || "Untitled canvas"}`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => void handleTogglePin()}
            >
              <Pin className="h-4 w-4 mr-2" />
              {canvas.isPinned ? "Unpin" : "Pin"}
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => void handleDelete()}
              className="text-destructive focus:text-destructive"
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
