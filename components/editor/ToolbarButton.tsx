import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ToolbarButtonProps {
  label: string;
  /** Shown after the label in the tooltip. */
  shortcut?: string;
  /** Set for buttons that switch something on and off. */
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
  children: ReactNode;
}

export function ToolbarButton({ label, shortcut, active, disabled, onClick, className, children }: ToolbarButtonProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
      disabled={disabled}
      // Keep the caret and selection in the note.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "size-9 p-0 text-muted-foreground hover:text-foreground max-[389px]:w-8 md:size-8",
        active && "bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary dark:hover:bg-primary/15",
        className,
      )}
    >
      {children}
    </Button>
  );
}
