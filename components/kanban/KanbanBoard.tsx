"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";

import { useQuery, useMutation, useConvexAuth } from "convex/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import {
  DragDropContext,
  Draggable,
  Droppable,
  type DropResult,
} from "@hello-pangea/dnd";
import {
  ArrowLeft,
  MoreHorizontal,
  PanelLeft,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
} from "lucide-react";

import type { Doc, Id } from "@/convex/_generated/dataModel";
import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SaveStatus } from "@/components/SaveStatus";
import { useToast } from "@/components/ui/toast-notification";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { appHotkeys } from "@/lib/hotkeys";
import { stripHtmlToText } from "@/lib/html-utils";
import { cn } from "@/lib/utils";

import { KanbanColumn } from "./KanbanColumn";
import { KanbanCardModal } from "./KanbanCardModal";
import { MobileColumnPicker } from "./MobileColumnPicker";
import { KanbanDropdown } from "./KanbanDropdown";
import { KanbanTitleField } from "./KanbanTitleField";
import styles from "./Kanban.module.css";

interface KanbanBoardProps {
  board: Doc<"kanbanBoards">;
  tags: Doc<"tags">[];
  onToggleSidebar: () => void;
  sidebarOpen: boolean;
  initialColumns?: Doc<"kanbanColumns">[];
  initialCards?: Doc<"kanbanCards">[];
  linkedCard?: { id: string; dismiss: () => void };
}

// Keyboard focus moves between these stops in each column: its tasks, then its Add task button.
const COLUMN_STOPS = "[data-kanban-card-open], [data-kanban-add-task]";

function columnStops(column: HTMLElement) {
  return [...column.querySelectorAll<HTMLElement>(COLUMN_STOPS)];
}

export function KanbanBoard({
  board,
  tags,
  onToggleSidebar,
  sidebarOpen,
  initialColumns,
  initialCards,
  linkedCard,
}: KanbanBoardProps) {
  const { isAuthenticated } = useConvexAuth();
  const columns =
    useQuery(
      api.kanban.listColumns,
      isAuthenticated ? { boardId: board._id } : "skip",
    ) ?? initialColumns;
  const cards =
    useQuery(
      api.kanban.listCards,
      isAuthenticated ? { boardId: board._id } : "skip",
    ) ?? initialCards;
  const moveCard = useMutation(api.kanban.moveCard).withOptimisticUpdate(
    (store, args) => {
      const query = { boardId: board._id };
      const current = store.getQuery(api.kanban.listCards, query);
      if (current)
        store.setQuery(
          api.kanban.listCards,
          query,
          current.map((card) =>
            card._id === args.id
              ? { ...card, columnId: args.columnId, order: args.order }
              : card,
          ),
        );
    },
  );
  const reorder = useMutation(api.kanban.reorderColumns).withOptimisticUpdate(
    (store, args) => {
      const query = { boardId: board._id };
      const current = store.getQuery(api.kanban.listColumns, query);
      if (current)
        store.setQuery(
          api.kanban.listColumns,
          query,
          current
            .map((col) => ({
              ...col,
              order: (args.orderedIds.indexOf(col._id) + 1) * 1000,
            }))
            .sort((a, b) => a.order - b.order),
        );
    },
  );
  const createColumn = useMutation(api.kanban.createColumn);
  const updateBoard = useMutation(api.kanban.updateBoard);
  const removeBoard = useMutation(api.kanban.softDeleteBoard);
  const pin = useMutation(api.kanban.togglePinBoard);
  const [title, setTitle] = useState(board.title);
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState("");
  const [due, setDue] = useState("all");
  const [columnTitle, setColumnTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const [addingTaskTo, setAddingTaskTo] = useState<Id<"kanbanColumns"> | null>(null);
  const boardAreaRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  // A task moved from the keyboard keeps focus once it renders in its new column.
  const refocusRef = useRef<{ cardId: string; columnId: string } | null>(null);
  const [movingCardId, setMovingCardId] = useState<Id<"kanbanCards"> | null>(
    null,
  );
  const movingCard = cards?.find((card) => card._id === movingCardId);
  const linkedTask = linkedCard && cards?.find((card) => card._id === linkedCard.id);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(false);
  const retryRef = useRef<(() => Promise<unknown>) | null>(null);
  const { error, success } = useToast();
  async function run(action: () => Promise<unknown>) {
    setPending((value) => value + 1);
    setFailed(false);
    try {
      await action();
      return true;
    } catch (cause) {
      console.error("Failed KanbanBoard action:", cause);
      retryRef.current = action;
      setFailed(true);
      error(
        "Could not save board",
        cause instanceof Error ? cause.message : "Try again.",
      );
      return false;
    } finally {
      setPending((value) => value - 1);
    }
  }
  const filtering = !!query.trim() || !!tag || due !== "all";
  const grouped = new Map(
    (columns ?? []).map((col) => [col._id, Array<Doc<"kanbanCards">>()]),
  );
  for (const card of cards ?? []) grouped.get(card.columnId)?.push(card);
  for (const group of grouped.values()) group.sort((a, b) => a.order - b.order);
  // Oxlint's purity rule also flags `new Date()`, which ESLint's did not; left as it was.
  // eslint-disable-next-line react/purity
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const tomorrow = today.getTime() + 86400000;
  function visible(card: Doc<"kanbanCards">) {
    return (
      (!query.trim() ||
        `${card.title} ${stripHtmlToText(card.description ?? "")}`
          .toLowerCase()
          .includes(query.trim().toLowerCase())) &&
      (!tag || card.tagIds?.some((id) => id === tag)) &&
      (due === "all" ||
        (card.dueDate !== undefined &&
          (due === "overdue"
            ? card.dueDate < today.getTime()
            : due === "today"
              ? card.dueDate >= today.getTime() && card.dueDate < tomorrow
              : card.dueDate >= tomorrow)))
    );
  }
  function drag(result: DropResult) {
    const { destination, source, type, draggableId } = result;
    if (
      !destination ||
      !columns ||
      !cards ||
      (destination.index === source.index &&
        destination.droppableId === source.droppableId)
    )
      return;
    if (type === "COLUMN") {
      const ids = columns.map((col) => col._id);
      const [moved] = ids.splice(source.index, 1);
      if (!moved) return;
      ids.splice(destination.index, 0, moved);
      void run(() => reorder({ boardId: board._id, orderedIds: ids }));
      return;
    }
    if (filtering) return;
    const card = cards.find((item) => item._id === draggableId);
    const column = columns.find((item) => item._id === destination.droppableId);
    if (!card || !column) return;
    const others = (grouped.get(column._id) ?? []).filter(
      (item) => item._id !== card._id,
    );
    const before = others[destination.index - 1];
    const after = others[destination.index];
    const order =
      before && after
        ? (before.order + after.order) / 2
        : before
          ? before.order + 1000
          : after
            ? after.order / 2
            : 1000;
    void run(() => moveCard({ id: card._id, columnId: column._id, order }));
  }

  /** The column holding keyboard focus, if any. */
  function focusedColumnId() {
    return document.activeElement?.closest<HTMLElement>("[data-kanban-column]")?.dataset.kanbanColumn;
  }

  /** Moves keyboard focus between tasks (`rowStep`) or to the same place in a neighbouring column (`columnStep`). */
  function moveFocus(columnStep: number, rowStep: number) {
    const area = boardAreaRef.current;
    if (!area) return;
    const columnElements = [...area.querySelectorAll<HTMLElement>("[data-kanban-column]")];
    const current = document.activeElement?.closest<HTMLElement>("[data-kanban-column]");
    const columnIndex = current ? columnElements.indexOf(current) : -1;
    if (!current || columnIndex === -1) {
      if (columnElements[0]) columnStops(columnElements[0])[0]?.focus();
      return;
    }
    const stops = columnStops(current);
    const activeCard = document.activeElement?.closest("[data-kanban-card]");
    // Focus anywhere in a task counts as that task; -1 while it is in the column's header.
    const position = stops.findIndex((stop) =>
      activeCard ? stop.closest("[data-kanban-card]") === activeCard : stop.contains(document.activeElement),
    );
    if (rowStep) {
      if (position + rowStep >= 0) stops[position + rowStep]?.focus();
      return;
    }
    const next = columnElements[columnIndex + columnStep];
    if (!next) return;
    const nextStops = columnStops(next);
    const onAddTask = position === stops.length - 1;
    // Keep the row where the next column has one, else land on its last task (or Add task when empty).
    const index = onAddTask ? nextStops.length - 1 : Math.min(Math.max(position, 0), Math.max(nextStops.length - 2, 0));
    nextStops[index]?.focus();
  }

  /** Moves the focused task to the end of the previous or next column. */
  function moveFocusedTask(step: number) {
    const cardId = document.activeElement?.closest<HTMLElement>("[data-kanban-card]")?.dataset.kanbanCard;
    const card = cards?.find((item) => item._id === cardId);
    if (!card || !columns) return;
    const destination = columns[columns.findIndex((column) => column._id === card.columnId) + step];
    if (!destination) return;
    const last = grouped.get(destination._id)?.at(-1);
    refocusRef.current = { cardId: card._id, columnId: destination._id };
    void run(() => moveCard({ id: card._id, columnId: destination._id, order: (last?.order ?? 0) + 1000 })).then((saved) => {
      if (!saved) refocusRef.current = null;
    });
  }

  useEffect(() => {
    const pending = refocusRef.current;
    if (!pending) return;
    const button = boardAreaRef.current?.querySelector<HTMLElement>(
      `[data-kanban-column="${pending.columnId}"] [data-kanban-card="${pending.cardId}"] [data-kanban-card-open]`,
    );
    if (!button) return;
    refocusRef.current = null;
    button.focus();
  }, [cards]);

  useHotkey(
    appHotkeys["board.newTask"],
    () => {
      const columnId = focusedColumnId();
      setAddingTaskTo(columns?.find((column) => column._id === columnId)?._id ?? columns?.[0]?._id ?? null);
    },
    { enabled: !!columns?.length },
  );
  useHotkey(appHotkeys["board.newColumn"], () => setAdding(true), { enabled: !!columns && !!cards });
  useHotkey(appHotkeys["board.search"], () => {
    searchRef.current?.focus();
    searchRef.current?.select();
  });
  // Arrow keys only move focus while it is on the board's columns.
  useHotkey(appHotkeys["board.focusUp"], () => moveFocus(0, -1), { target: boardAreaRef });
  useHotkey(appHotkeys["board.focusDown"], () => moveFocus(0, 1), { target: boardAreaRef });
  useHotkey(appHotkeys["board.focusLeft"], () => moveFocus(-1, 0), { target: boardAreaRef });
  useHotkey(appHotkeys["board.focusRight"], () => moveFocus(1, 0), { target: boardAreaRef });
  useHotkey(appHotkeys["board.moveTaskLeft"], () => moveFocusedTask(-1), { target: boardAreaRef });
  useHotkey(appHotkeys["board.moveTaskRight"], () => moveFocusedTask(1), { target: boardAreaRef });

  return (
    <div className={`flex h-full min-h-0 min-w-0 flex-col overflow-hidden ${styles.surface}`}>
      <header className="@container border-b bg-background px-3 py-2 sm:px-5 sm:py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <Button asChild variant="ghost" size="sm" className="h-10 px-2 @lg:h-8">
            <Link href="/notes">
              <ArrowLeft size={14} />
              <span className="hidden @lg:inline">Back to notes</span>
              <span className="@lg:hidden">Notes</span>
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-10 @lg:size-8"
            aria-label="Choose boards"
            aria-expanded={sidebarOpen}
            onClick={onToggleSidebar}
          >
            <PanelLeft size={16} />
          </Button>
          <div className="order-last min-w-0 basis-full @lg:order-none @lg:flex-1 @lg:basis-0">
            {editing ? (
              <KanbanTitleField
                aria-label="Board title"
                value={title}
                onValueChange={setTitle}
                autoFocus
                className="px-2 text-lg font-semibold tracking-tight @lg:py-1"
                onKeyDown={(e) => {
                  if (e.key === "Escape") setEditing(false);
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    setEditing(false);
                    if (title.trim())
                      void run(() =>
                        updateBoard({ id: board._id, title: title.trim() }),
                      );
                  }
                }}
                onBlur={() => {
                  setEditing(false);
                  if (title.trim() && title.trim() !== board.title)
                    void run(() =>
                      updateBoard({ id: board._id, title: title.trim() }),
                    );
                }}
              />
            ) : (
              <button
                className="min-h-10 w-full rounded-md px-2 py-1.5 text-left text-lg font-semibold leading-6 tracking-tight [overflow-wrap:anywhere] @lg:w-auto @lg:min-h-8 @lg:py-1"
                aria-label="Rename board"
                onClick={() => {
                  setTitle(board.title);
                  setEditing(true);
                }}
              >
                {board.title}
              </button>
            )}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <SaveStatus
              status={failed ? "error" : pending ? "saving" : "saved"}
              retry={() => {
                if (retryRef.current) void run(retryRef.current);
              }}
            />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-10 @lg:size-8"
                  aria-label="Board options"
                >
                  <MoreHorizontal size={16} />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className={styles.menu}>
                <DropdownMenuItem
                  onClick={() => {
                    setTitle(board.title);
                    setEditing(true);
                  }}
                >
                  <Pencil size={14} />
                  Rename board
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => void run(() => pin({ id: board._id }))}
                >
                  <Pin size={14} />
                  {board.isPinned ? "Unpin board" : "Pin board"}
                </DropdownMenuItem>
                <DropdownMenuItem
                  className="text-destructive"
                  onClick={() =>
                    void run(async () => {
                      await removeBoard({ id: board._id });
                      success("Board moved to recently deleted");
                    })
                  }
                >
                  <Trash2 size={14} />
                  Delete board
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2 pb-1 @lg:mt-3 @lg:flex-nowrap @lg:pb-0">
          <label className="relative basis-full @lg:max-w-[300px] @lg:flex-1 @lg:basis-0">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              ref={searchRef}
              aria-label="Search tasks"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a task..."
              className="h-10 pl-9 text-base @lg:h-9 @lg:text-xs"
            />
          </label>
          <div className={cn("-m-1 flex min-w-0 flex-1 gap-2 overflow-x-auto p-1 @lg:flex-none", styles.filters)}>
            <KanbanDropdown
              label="Filter tasks by tag"
              value={tag}
              onChange={setTag}
              options={[{ value: "", label: "All tags" }, ...tags.map((item) => ({ value: item._id, label: item.name }))]}
            />
            <KanbanDropdown
              label="Filter tasks by due date"
              value={due}
              onChange={setDue}
              options={[
                { value: "all", label: "Any due date" },
                { value: "overdue", label: "Overdue" },
                { value: "today", label: "Due today" },
                { value: "upcoming", label: "Upcoming" },
              ]}
            />
          </div>
          <span className="ml-auto shrink-0 pl-1 text-xs tabular-nums text-muted-foreground">
            {cards?.filter(visible).length ?? 0} tasks
          </span>
        </div>
        {filtering && (
          <p className="mt-1 text-xs text-muted-foreground @lg:mt-3">
            Move tasks using their Move button while filtering.{" "}
            <button
              className="py-1.5 text-primary underline @lg:py-0"
              onClick={() => {
                setQuery("");
                setTag("");
                setDue("all");
              }}
            >
              Clear filters to drag
            </button>
          </p>
        )}
      </header>
      <div ref={boardAreaRef} className="flex min-h-0 flex-1 flex-col">
        {!columns || !cards ? (
          <div role="status" className="p-8 text-sm text-muted-foreground">
            Loading your board...
          </div>
        ) : (
          <DragDropContext onDragEnd={drag}>
            <Droppable
              droppableId="board-columns"
              direction="horizontal"
              type="COLUMN"
            >
              {(provided) => (
                <div
                  ref={provided.innerRef}
                  {...provided.droppableProps}
                  // No scroll snapping: dragging between columns on a phone needs the board to rest partway.
                  className="flex min-h-0 flex-1 items-start gap-3 overflow-x-auto overflow-y-hidden bg-muted/15 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:gap-4 sm:p-5 sm:pb-[max(1.25rem,env(safe-area-inset-bottom))]"
                >
                  {columns.map((column, index) => (
                    <Draggable
                      disableInteractiveElementBlocking
                      key={column._id}
                      draggableId={column._id}
                      index={index}
                    >
                      {(dragProvided) => (
                        <div
                          ref={dragProvided.innerRef}
                          {...dragProvided.draggableProps}
                          className="h-full shrink-0"
                        >
                          <KanbanColumn
                            column={column}
                            allColumns={columns}
                            cards={(grouped.get(column._id) ?? []).filter(
                              visible,
                            )}
                            totalCards={(grouped.get(column._id) ?? []).length}
                            tags={tags}
                            dragHandleProps={dragProvided.dragHandleProps}
                            filtering={filtering}
                            onMoveCard={setMovingCardId}
                            onAddTask={() => setAddingTaskTo(column._id)}
                          />
                        </div>
                      )}
                    </Draggable>
                  ))}
                  {provided.placeholder}
                  <div className="w-[280px] shrink-0">
                    {adding ? (
                      <form
                        className="space-y-3 rounded-xl border bg-card p-4"
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (
                            columnTitle.trim() &&
                            (await run(() =>
                              createColumn({
                                boardId: board._id,
                                title: columnTitle.trim(),
                              }),
                            ))
                          ) {
                            setColumnTitle("");
                            setAdding(false);
                          }
                        }}
                      >
                        <Input
                          aria-label="New column title"
                          value={columnTitle}
                          onChange={(e) => setColumnTitle(e.target.value)}
                          placeholder="Column title"
                          autoFocus
                        />
                        <div className="flex gap-2">
                          <Button size="sm" disabled={pending > 0}>
                            Add column
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            type="button"
                            onClick={() => setAdding(false)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </form>
                    ) : (
                      <Button
                        variant="outline"
                        className="h-11 w-full justify-start border-dashed text-muted-foreground sm:h-9"
                        onClick={() => setAdding(true)}
                      >
                        <Plus size={15} />
                        Add column
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </Droppable>
          </DragDropContext>
        )}
      </div>
      {movingCard && columns && (
        <MobileColumnPicker
          key={movingCard._id}
          open
          onClose={() => setMovingCardId(null)}
          columns={columns}
          currentColumnId={movingCard.columnId}
          cardId={movingCard._id}
          boardId={board._id}
        />
      )}
      {addingTaskTo && columns && (
        <KanbanCardModal
          key={addingTaskTo}
          boardId={board._id}
          columnId={addingTaskTo}
          columns={columns}
          tags={tags}
          open
          onClose={() => setAddingTaskTo(null)}
        />
      )}
      {linkedTask && columns && (
        <KanbanCardModal
          key={linkedTask._id}
          card={linkedTask}
          columns={columns}
          tags={tags}
          open
          onClose={linkedCard.dismiss}
        />
      )}
    </div>
  );
}
