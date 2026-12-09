"use client";

import { useId, type ReactNode } from "react";
import { HotkeysProvider } from "@tanstack/react-hotkeys";

interface DialogHotkeysScopeProps {
  /** Readable prefix for the scope, shown in devtools. */
  name: string;
  children: ReactNode;
}

/**
 * Lets an open dialog own the keyboard, so page shortcuts such as G-sequences or `?` don't
 * fire behind it. Render it inside the dialog's content, which mounts only while open.
 * Each instance gets its own scope, so a dialog opened from another doesn't share one.
 */
export function DialogHotkeysScope({ name, children }: DialogHotkeysScopeProps) {
  return (
    <HotkeysProvider scope={`${name}-${useId()}`} exclusive>
      {children}
    </HotkeysProvider>
  );
}
