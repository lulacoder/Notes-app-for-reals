"use client";

import type { ComponentProps } from "react";

import { TitleTextarea } from "@/components/editor/TitleTextarea";
import { cn } from "@/lib/utils";

// The shared title field, boxed like the other board inputs and ready to continue the text.
export function KanbanTitleField({ className, ...props }: ComponentProps<typeof TitleTextarea>) {
  return (
    <TitleTextarea
      {...props}
      onFocus={({ currentTarget }) => {
        currentTarget.setSelectionRange(currentTarget.value.length, currentTarget.value.length);
      }}
      className={cn(
        "min-h-10 rounded-md border border-input px-3 py-1.5 text-base leading-6 shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30",
        className,
      )}
    />
  );
}
