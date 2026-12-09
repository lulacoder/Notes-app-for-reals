"use client";

import { Fragment, useId, type ReactNode } from "react";
import {
  HotkeysProvider,
  useAppHotkeyList,
  useFormatForDisplay,
  useHotkey,
  type Hotkey,
  type RegisteredAppHotkeyListItem,
} from "@tanstack/react-hotkeys";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ADMIN_HOTKEY_IDS, appHotkeys } from "@/lib/hotkeys";
import { cn } from "@/lib/utils";

interface KeyboardShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAdmin: boolean;
}

interface ShortcutGroup {
  name: string;
  items: RegisteredAppHotkeyListItem[];
}

/** The cheat sheet: every app shortcut, grouped, with the user's current bindings. */
export function KeyboardShortcutsDialog({ open, onOpenChange, isAdmin }: KeyboardShortcutsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-h-[min(40rem,calc(100dvh-4rem))] sm:max-w-xl">
        {/* Mounted only while the dialog is open, so its exclusive scope ends when it closes. */}
        <ShortcutsScope>
          <ShortcutsPanel isAdmin={isAdmin} onClose={() => onOpenChange(false)} />
        </ShortcutsScope>
      </DialogContent>
    </Dialog>
  );
}

function ShortcutsScope({ children }: { children: ReactNode }) {
  // Owns the keyboard while open; unique per instance so stacked dialogs don't share a scope.
  return (
    <HotkeysProvider scope={`keyboard-shortcuts-${useId()}`} exclusive>
      {children}
    </HotkeysProvider>
  );
}

function ShortcutsPanel({ isAdmin, onClose }: { isAdmin: boolean; onClose: () => void }) {
  // The page's own `?` is suspended while this dialog owns the keyboard, so the same key closes it here.
  useHotkey(appHotkeys["help.shortcuts"], onClose);
  const headingId = useId();
  const items = useAppHotkeyList().filter(
    (item) => isAdmin || !ADMIN_HOTKEY_IDS.has(item.appHotkey.id),
  );

  return (
    <>
      <DialogHeader className="border-b px-4 py-4 pr-12 text-left sm:px-6">
        <DialogTitle>Keyboard shortcuts</DialogTitle>
        <DialogDescription>Dimmed shortcuts aren&apos;t available on this page.</DialogDescription>
      </DialogHeader>
      <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
        {groupShortcuts(items).map((group, index) => (
          <section key={group.name}>
            <h3 id={`${headingId}-${index}`} className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {group.name}
            </h3>
            <ul aria-labelledby={`${headingId}-${index}`} className="divide-y divide-border/60">
              {group.items.map((item) => (
                <ShortcutRow key={item.appHotkey.id} item={item} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

/** Groups in declaration order, so the catalog's order is the cheat sheet's order. */
function groupShortcuts(items: RegisteredAppHotkeyListItem[]): ShortcutGroup[] {
  const groups = new Map<string, RegisteredAppHotkeyListItem[]>();
  for (const item of items) {
    const name = item.appHotkey.meta?.group ?? "Other";
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return [...groups].map(([name, groupItems]) => ({ name, items: groupItems }));
}

interface ShortcutRowProps {
  item: RegisteredAppHotkeyListItem;
}

/** One shortcut. Rebinding controls for `item.appHotkey.id` belong in this row. */
export function ShortcutRow({ item }: ShortcutRowProps) {
  const { appHotkey, status } = item;
  // Hotkeys suspended by this dialog's exclusive scope still work once it closes.
  const available = status === "active" || status === "suspended";

  return (
    <li
      data-status={status}
      className={cn("flex items-center justify-between gap-3 py-2 text-sm", !available && "opacity-60")}
    >
      <div className="min-w-0">
        <p className="font-medium">
          {appHotkey.meta?.name ?? appHotkey.id}
          {!available && <span className="sr-only"> (not available on this page)</span>}
        </p>
        {appHotkey.meta?.description && (
          <p className="text-xs text-muted-foreground">{appHotkey.meta.description}</p>
        )}
      </div>
      <ShortcutKeys hotkey={appHotkey.hotkey} />
    </li>
  );
}

function ShortcutKeys({ hotkey }: { hotkey: Hotkey | null }) {
  const formatForDisplay = useFormatForDisplay();
  if (!hotkey) return <span className="shrink-0 text-xs text-muted-foreground">Not set</span>;

  const steps = typeof hotkey === "string"
    ? [formatForDisplay(hotkey, { parts: true })]
    : formatForDisplay(hotkey, { parts: true });
  const label = formatForDisplay(hotkey, { useSymbols: { modifiers: false }, sequenceSeparator: " then " });

  return (
    <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
      <span className="sr-only">{label}</span>
      {steps.map((keys, step) => (
        <Fragment key={step}>
          {step > 0 && <span aria-hidden className="px-0.5 text-xs text-muted-foreground">then</span>}
          {keys.map((key, index) => (
            <kbd
              key={index}
              aria-hidden
              className="min-w-6 rounded border bg-muted px-1.5 py-0.5 text-center font-sans text-xs text-foreground"
            >
              {key}
            </kbd>
          ))}
        </Fragment>
      ))}
    </span>
  );
}
