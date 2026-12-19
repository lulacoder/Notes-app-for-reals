"use client";

import { useCustomHotkeys } from "@tanstack/react-hotkeys";
import { Keyboard } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useOpenKeyboardShortcuts } from "@/components/KeyboardShortcuts";

/** Opens the shortcuts dialog in Customize mode, where users can change or turn off any shortcut. */
export function KeyboardShortcutsSection() {
  const openShortcuts = useOpenKeyboardShortcuts();
  const customized = Object.keys(useCustomHotkeys().customHotkeys).length;
  if (!openShortcuts) return null;

  return (
    <div className="w-full px-5 pb-10 sm:px-10">
      <section
        aria-labelledby="keyboard-shortcuts-heading"
        className="mx-auto max-w-xl rounded-xl border bg-card p-5 sm:p-6"
      >
        <h2 id="keyboard-shortcuts-heading" className="text-lg font-medium">
          Keyboard shortcuts
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Change, turn off, or reset any shortcut, including single-key ones such as G then N. Changes are saved in this
          browser.
        </p>
        {customized > 0 && (
          <p className="mt-2 text-sm">
            {customized === 1 ? "1 shortcut is customized." : `${customized} shortcuts are customized.`}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          className="mt-5 max-sm:h-10"
          onClick={() => openShortcuts({ customize: true })}
        >
          <Keyboard size={16} />
          Customize shortcuts
        </Button>
      </section>
    </div>
  );
}
