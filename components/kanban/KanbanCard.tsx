"use client";

import { useState } from "react";

import { Draggable } from "@hello-pangea/dnd";
import { ArrowRightLeft, Calendar, GripVertical } from "lucide-react";
import { format, isBefore, startOfDay } from "date-fns";

import type { Doc, Id } from "@/convex/_generated/dataModel";
import { cn } from "@/lib/utils";
import { stripHtmlToText } from "@/lib/html-utils";
import { tagColorProps } from "@/lib/tag-color";

import { KanbanCardModal } from "./KanbanCardModal";

interface KanbanCardProps {
  card: Doc<"kanbanCards">;
  index: number;
  tags: Doc<"tags">[];
  columns: Doc<"kanbanColumns">[];
  dragDisabled: boolean;
  onMoveCard: (id: Id<"kanbanCards">) => void;
}

export function KanbanCard({
  card,
  index,
  tags,
  columns,
  dragDisabled,
  onMoveCard,
}: KanbanCardProps) {
  const [open, setOpen] = useState(false);
  const cardTags = tags.filter((tag) => card.tagIds?.includes(tag._id));
  return (
    <>
      <Draggable
        disableInteractiveElementBlocking
        draggableId={card._id}
        index={index}
        isDragDisabled={dragDisabled}
      >
        {(provided, snapshot) => (
          <article
            ref={provided.innerRef}
            {...provided.draggableProps}
            data-kanban-card={card._id}
            className={cn(
              "group rounded-lg border bg-card shadow-sm transition-[box-shadow,border-color] hover:border-primary/30 hover:shadow-md",
              snapshot.isDragging && "ring-2 ring-primary/25 shadow-lg",
            )}
          >
            <button
              className="block w-full rounded-t-lg p-3 pb-1 text-left [overflow-wrap:anywhere] md:pb-3"
              onClick={() => setOpen(true)}
              aria-label={`Open task: ${card.title}`}
              data-kanban-card-open=""
            >
              {cardTags.length > 0 && (
                <span className="mb-2 flex flex-wrap gap-1">
                  {cardTags.slice(0, 3).map((tag) => {
                    const color = tagColorProps(tag.color);
                    return (
                      <span
                        key={tag._id}
                        style={color.style}
                        className={cn(
                          "max-w-full rounded px-1.5 py-0.5 text-[11px] font-medium text-white",
                          color.className,
                        )}
                      >
                        {tag.name}
                      </span>
                    );
                  })}
                </span>
              )}
              <span className="block text-sm font-medium leading-snug">
                {card.title}
              </span>
              {card.description && (
                <span className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                  {stripHtmlToText(card.description)}
                </span>
              )}
            </button>
            <div className="flex items-center gap-1 pb-1 pl-3 pr-1.5 md:gap-2 md:px-3 md:pb-2.5">
              {card.dueDate !== undefined && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px]",
                    isBefore(card.dueDate, startOfDay(new Date()))
                      ? "bg-destructive/10 text-destructive"
                      : "bg-muted text-muted-foreground",
                  )}
                >
                  <Calendar size={11} />
                  {format(card.dueDate, "MMM d")}
                </span>
              )}
              <button
                {...provided.dragHandleProps}
                disabled={dragDisabled}
                className="ml-auto grid size-9 place-items-center rounded text-muted-foreground disabled:opacity-30 md:size-6"
                aria-label={`Drag ${card.title}`}
              >
                <GripVertical size={13} />
              </button>
              <button
                onClick={() => onMoveCard(card._id)}
                className="inline-flex h-9 items-center gap-1.5 rounded px-2 text-xs text-muted-foreground md:h-6 md:gap-1 md:px-1.5 md:text-[11px] hover:bg-muted hover:text-foreground"
                aria-label={`Move ${card.title}`}
              >
                <ArrowRightLeft size={12} />
                Move
              </button>
            </div>
          </article>
        )}
      </Draggable>
      {open && (
        <KanbanCardModal
          key={card._id}
          card={card}
          columns={columns}
          tags={tags}
          open
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
