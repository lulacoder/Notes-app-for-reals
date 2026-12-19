"use client";

import { useMemo } from "react";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Pin } from "lucide-react";
import { motion } from "framer-motion";
import { DocumentLink } from "@/components/DocumentLink";
import { ViewTransition } from "react";
import { getRelativeTime } from "@/lib/relative-time";
import { tagColorProps } from "@/lib/tag-color";
import { cn } from "@/lib/utils";

interface NoteCardProps {
  note: {
    _id: Id<"notes">;
    title: string;
    preview: string;
    thumbnail: string | null;
    updatedAt: number;
    isPinned?: boolean;
    tagIds?: Id<"tags">[];
  };
  tags: Array<{
    _id: Id<"tags">;
    name: string;
    color: string;
  }>;
  isSelected: boolean;
}

export function NoteCard({ note, tags, isSelected }: NoteCardProps) {
  const tagsById = useMemo(() => {
    return new Map(tags.map((tag) => [tag._id, tag]));
  }, [tags]);

  const noteTags = useMemo(() => {
    return (note.tagIds || [])
      .map((tagId) => tagsById.get(tagId))
      .filter((tag): tag is NonNullable<typeof tag> => Boolean(tag));
  }, [note.tagIds, tagsById]);

  const { preview, thumbnail } = note;

  return (
    <DocumentLink kind="note" id={note._id} className="block h-full">
      <motion.div
        layout
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
        className={cn(
          "group relative flex h-full cursor-pointer flex-col rounded-xl border bg-card p-4 transition-all duration-200",
          "hover:shadow-lg hover:border-primary/20",
          isSelected && "ring-2 ring-primary border-primary/50 shadow-md",
        )}
      >
        {/* Pin indicator */}
        {note.isPinned && (
          <div className="absolute -top-2 -right-2 z-10">
            <motion.div
              initial={{ rotate: -20, scale: 0 }}
              animate={{ rotate: 0, scale: 1 }}
              className="bg-amber-500 text-white p-1.5 rounded-full shadow-md"
            >
              <Pin className="h-3 w-3 fill-current" />
            </motion.div>
          </div>
        )}

        {/* Thumbnail */}
        {thumbnail && (
          <div className="mb-3 -mx-1 -mt-1 rounded-lg overflow-hidden aspect-video bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img loading="lazy" src={thumbnail} alt="" className="w-full h-full object-cover" />
          </div>
        )}

        {/* Title */}
        <ViewTransition name={`note-title-${note._id}`}>
          <h3 className="font-semibold text-base leading-snug mb-1 line-clamp-2 wrap-anywhere group-hover:text-primary transition-colors">
            {note.title || "Untitled"}
          </h3>
        </ViewTransition>

        {/* Preview text */}
        <p className="text-sm text-muted-foreground line-clamp-2 wrap-anywhere mb-3 min-h-[2.5rem]">
          {preview || "Empty note"}
        </p>

        {/* Footer: Tags + Date */}
        <div className="mt-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 flex-wrap flex-1 min-w-0">
            {noteTags.slice(0, 2).map((tag) => {
              const color = tagColorProps(tag.color);
              return (
                <Badge
                  key={tag._id}
                  className={cn(
                    "max-w-full shrink text-white text-[11px] sm:text-[10px] px-2 sm:px-1.5 py-0",
                    color.className,
                  )}
                  style={color.style}
                >
                  <span className="truncate">{tag.name}</span>
                </Badge>
              );
            })}
            {noteTags.length > 2 && (
              <span className="text-[11px] sm:text-[10px] text-muted-foreground">+{noteTags.length - 2}</span>
            )}
          </div>
          <span className="text-[11px] sm:text-[10px] text-muted-foreground whitespace-nowrap">
            {getRelativeTime(note.updatedAt)}
          </span>
        </div>
      </motion.div>
    </DocumentLink>
  );
}
