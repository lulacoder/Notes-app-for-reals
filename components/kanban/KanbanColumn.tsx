"use client";

import { useRef, useState } from "react";

import {
  Droppable,
  type DraggableProvidedDragHandleProps,
} from "@hello-pangea/dnd";
import { useMutation } from "convex/react";
import {
  GripVertical,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";

import type { Doc, Id } from "@/convex/_generated/dataModel";
import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast-notification";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";

import { KanbanCard } from "./KanbanCard";
import { KanbanCardModal } from "./KanbanCardModal";
import { KanbanTitleField } from "./KanbanTitleField";
import styles from "./Kanban.module.css";

interface KanbanColumnProps {
  column: Doc<"kanbanColumns">;
  allColumns: Doc<"kanbanColumns">[];
  cards: Doc<"kanbanCards">[];
  totalCards: number;
  boardId: Id<"kanbanBoards">;
  tags: Doc<"tags">[];
  dragHandleProps: DraggableProvidedDragHandleProps | null | undefined;
  filtering: boolean;
  onMoveCard: (id: Id<"kanbanCards">) => void;
}

export function KanbanColumn({
  column,
  allColumns,
  cards,
  totalCards,
  boardId,
  tags,
  dragHandleProps,
  filtering,
  onMoveCard,
}: KanbanColumnProps) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(column.title);
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState(false);
  const running = useRef(false);
  const [deleting, setDeleting] = useState(false);
  const [destination, setDestination] = useState(
    allColumns.find((item) => item._id !== column._id)?._id ?? "",
  );
  const update = useMutation(api.kanban.updateColumn);
  const remove = useMutation(api.kanban.deleteColumn);
  const { error } = useToast();
  async function run(action: () => Promise<unknown>, done: () => void) {
    if (running.current) return;
    running.current = true;
    setPending(true);
    try {
      await action();
      done();
    } catch (cause) {
      console.error("Failed KanbanColumn action:", cause);
      error(
        "Could not update column",
        cause instanceof Error ? cause.message : "Try again.",
      );
    } finally {
      running.current = false;
      setPending(false);
    }
  }
  function saveTitle() {
    if (!title.trim()) {
      setTitle(column.title);
      setEditing(false);
      return;
    }
    void run(
      () => update({ id: column._id, title: title.trim() }),
      () => setEditing(false),
    );
  }
  const target = allColumns.find(
    (item) => item._id === destination && item._id !== column._id,
  );
  return (
    <section
      className="flex h-full max-h-full w-[min(85vw,340px)] sm:w-[300px] flex-col rounded-xl border bg-muted/35"
      aria-label={`${column.title} column`}
    >
      <div className="flex items-start gap-1 p-2 md:gap-1.5 md:p-3">
        <button
          {...dragHandleProps}
          aria-label={`Reorder ${column.title} column`}
          className="grid size-9 shrink-0 place-items-center rounded text-muted-foreground md:h-7 md:w-6"
        >
          <GripVertical size={15} />
        </button>
        {editing ? (
          <KanbanTitleField
            autoFocus
            aria-label="Column title"
            className="min-h-9 px-2 font-semibold md:min-h-7 md:py-0.5 md:text-sm md:leading-6"
            value={title}
            onValueChange={setTitle}
            onBlur={saveTitle}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                saveTitle();
              }
              if (e.key === "Escape") setEditing(false);
            }}
          />
        ) : (
          <button
            className="min-h-9 min-w-0 flex-1 rounded py-2 text-left text-sm font-semibold leading-5 [overflow-wrap:anywhere] md:min-h-7 md:py-1"
            onClick={() => {
              setTitle(column.title);
              setEditing(true);
            }}
            aria-label={`Rename ${column.title} column`}
          >
            <span className="line-clamp-3">{column.title}</span>
          </button>
        )}
        <span className="mt-2 shrink-0 rounded-md bg-background px-1.5 py-0.5 text-[11px] text-muted-foreground md:mt-1">
          {filtering ? `${cards.length}/` : ""}
          {totalCards}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="size-9 md:size-7"
              aria-label={`Options for ${column.title} column`}
            >
              <MoreHorizontal size={15} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className={styles.menu}>
            <DropdownMenuItem
              onClick={() => {
                setTitle(column.title);
                setEditing(true);
              }}
            >
              <Pencil size={14} />
              Rename column
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-destructive"
              onClick={() => setDeleting(true)}
            >
              <Trash2 size={14} />
              Delete column
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Droppable droppableId={column._id} type="CARD">
        {(provided, snapshot) => (
          <div
            ref={provided.innerRef}
            {...provided.droppableProps}
            className={cn(
              "min-h-0 flex-1 space-y-2 overflow-y-auto px-2 pb-2 md:px-3",
              snapshot.isDraggingOver && "bg-primary/5",
            )}
          >
            {cards.map((card, index) => (
              <KanbanCard
                key={card._id}
                card={card}
                index={index}
                tags={tags}
                columns={allColumns}
                dragDisabled={filtering}
                onMoveCard={onMoveCard}
              />
            ))}
            {provided.placeholder}
            {cards.length === 0 && (
              <p className="rounded-lg border border-dashed px-3 py-5 text-center text-xs text-muted-foreground">
                {filtering
                  ? "No matching tasks"
                  : "Drop a task here or add your next step."}
              </p>
            )}
          </div>
        )}
      </Droppable>
      <div className="p-2 md:p-3">
        <Button
          variant="ghost"
          size="sm"
          className="h-10 w-full md:h-8 justify-start text-muted-foreground"
          onClick={() => setAdding(true)}
        >
          <Plus size={15} />
          Add task
        </Button>
      </div>
      {adding && (
        <KanbanCardModal
          boardId={boardId}
          columnId={column._id}
          columns={allColumns}
          tags={tags}
          open
          onClose={() => setAdding(false)}
        />
      )}
      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent className={styles.surface}>
          <AlertDialogTitle className="[overflow-wrap:anywhere]">Delete {column.title}?</AlertDialogTitle>
          <AlertDialogDescription>
            {totalCards
              ? `Choose where to move the ${totalCards} tasks before deleting this column. No tasks will be permanently deleted.`
              : "This removes the column. Any remaining tasks must be moved to another column."}
          </AlertDialogDescription>
          {allColumns.length > 1 && (
            <label className="space-y-2 text-sm">
              Move remaining tasks to
              <select
                aria-label="Destination for column tasks"
                className="mt-2 h-11 w-full min-w-0 rounded-md border bg-background px-3 text-base sm:h-10 sm:text-sm"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
              >
                {allColumns
                  .filter((item) => item._id !== column._id)
                  .map((item) => (
                    <option key={item._id} value={item._id}>
                      {item.title}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {totalCards > 0 && !target && (
            <p role="status" className="text-sm text-destructive">
              Create another column to keep these tasks before deleting this
              one.
            </p>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending || (totalCards > 0 && !target)}
              onClick={(e) => {
                e.preventDefault();
                void run(
                  () => remove({ id: column._id, targetColumnId: target?._id }),
                  () => setDeleting(false),
                );
              }}
            >
              {pending ? "Deleting..." : "Delete column"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
