"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { usePreloadedAuthQuery } from "@convex-dev/better-auth/nextjs/client";
import type { Preloaded } from "convex/react";
import { useConvexAuth, useMutation } from "convex/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { ArrowLeft, Pin, Trash2 } from "lucide-react";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
// Loaded with the route rather than after it, so the canvas is ready on arrival.
import { CanvasEditor } from "@/components/CanvasEditor";
import { CanvasSkeleton } from "@/components/canvas/CanvasSkeleton";
import { TitleTextarea } from "@/components/editor/TitleTextarea";
import { TagAssigner } from "@/components/TagManager";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useToast } from "@/components/ui/toast-notification";
import { appHotkeys } from "@/lib/hotkeys";
import { useUndoDelete } from "@/lib/use-undo-delete";

interface CanvasEditorPageClientProps {
  canvasId: Id<"canvases">;
  preloadedCanvas: Preloaded<typeof api.canvases.getCanvas>;
}

export function CanvasEditorPageClient({ canvasId, preloadedCanvas }: CanvasEditorPageClientProps) {
  const router = useRouter();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const [pendingCount, setPendingCount] = useState(0);
  const pending = pendingCount > 0;
  const metadataQueue = useRef(Promise.resolve());
  const { error } = useToast();
  const notifyDeleted = useUndoDelete();

  const canvas = usePreloadedAuthQuery(preloadedCanvas);
  const updateCanvas = useMutation(api.canvases.updateCanvas);
  const softDeleteCanvas = useMutation(api.canvases.softDeleteCanvas);
  const togglePin = useMutation(api.canvases.togglePin);
  const updateCanvasTags = useMutation(api.canvases.updateCanvasTags);

  async function saveMetadata(action: () => Promise<unknown>, done?: () => void) {
    setPendingCount((count) => count + 1);
    const request = metadataQueue.current.then(async () => {
      try {
        await action();
        done?.();
      } catch (cause) {
        console.error("Failed to update canvas metadata:", cause);
        error(
          "Could not update canvas",
          cause instanceof Error ? cause.message : "Try again. Your changes are still here.",
        );
      } finally {
        setPendingCount((count) => count - 1);
      }
    });
    metadataQueue.current = request;
    await request;
  }

  async function handleDelete() {
    await saveMetadata(
      () => softDeleteCanvas({ id: canvasId }),
      () => {
        notifyDeleted("canvas", canvasId);
        router.push("/canvas");
      },
    );
  }

  if (canvas === undefined || (!isLoading && !isAuthenticated)) return <CanvasSkeleton />;

  if (canvas === null) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-4">
        <h2 className="text-xl font-medium">Canvas not found</h2>
        <Button variant="outline" asChild>
          <Link href="/canvas"><ArrowLeft className="h-4 w-4" />Back to canvases</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="relative min-h-0 flex-1">
      <CanvasEditor
        key={canvasId}
        canvasId={canvasId}
        initialCanvas={canvas}
        title={
          <>
            <Link
              href="/canvas"
              aria-label="Back to canvases"
              className="grid size-9 shrink-0 place-items-center rounded-xl text-foreground/75 transition-colors hover:bg-accent hover:text-foreground"
            >
              <ArrowLeft size={17} />
            </Link>
            <CanvasTitle
              title={canvas.title}
              pending={pending}
              onSave={(title, done) => void saveMetadata(() => updateCanvas({ id: canvasId, title }), done)}
            />
            {canvas.isPinned && <Pin aria-label="Pinned" className="mx-2 size-3.5 shrink-0 fill-primary text-primary" />}
          </>
        }
        actions={
          <TagAssigner
            disabled={pending}
            selectedTagIds={canvas.tagIds || []}
            onUpdateTags={(tagIds) => saveMetadata(() => updateCanvasTags({ id: canvasId, tagIds }))}
          />
        }
        menuItems={
          <>
            <DropdownMenuItem disabled={pending} onSelect={() => void saveMetadata(() => togglePin({ id: canvasId }))}>
              <Pin size={15} />
              {canvas.isPinned ? "Unpin canvas" : "Pin canvas"}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={pending} className="text-destructive focus:text-destructive" onSelect={() => void handleDelete()}>
              <Trash2 size={15} />
              Delete canvas
            </DropdownMenuItem>
          </>
        }
      />
    </div>
  );
}

interface CanvasTitleProps {
  title: string;
  pending: boolean;
  onSave: (title: string, done: () => void) => void;
}

function CanvasTitle({ title, pending, onSave }: CanvasTitleProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [field, setField] = useState<HTMLTextAreaElement | null>(null);
  const cancelled = useRef(false);

  // Targeted at the field itself, which keeps every other key for typing.
  useHotkey(
    appHotkeys["canvas.rename.cancel"],
    () => {
      cancelled.current = true;
      setDraft(null);
    },
    { target: field, enabled: draft !== null },
  );

  function save() {
    const next = cancelled.current ? "" : draft?.trim();
    if (!next || next === title) return setDraft(null);
    onSave(next, () => setDraft(null));
  }

  if (draft === null)
    return (
      <button
        type="button"
        disabled={pending}
        title="Rename canvas"
        onClick={() => {
          cancelled.current = false;
          setDraft(title);
        }}
        className="min-h-9 min-w-0 rounded-lg px-2 py-1 text-left text-[13px] leading-4 font-semibold transition-colors hover:bg-accent @lg:text-sm @lg:leading-5"
      >
        <span className="line-clamp-3 wrap-anywhere">{title}</span>
      </button>
    );
  return (
    <TitleTextarea
      ref={setField}
      autoFocus
      aria-label="Canvas title"
      value={draft}
      readOnly={pending}
      onValueChange={setDraft}
      onEnter={(element) => element.blur()}
      onFocus={(event) => event.target.select()}
      onBlur={save}
      // Phones zoom in on fields with smaller text.
      className="min-w-0 flex-1 rounded-lg bg-accent px-2 py-1.5 text-base leading-5 font-semibold outline-none @lg:text-sm"
    />
  );
}
