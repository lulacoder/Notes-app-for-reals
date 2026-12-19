"use client";

import { createContext, Fragment, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { XIcon } from "lucide-react";
import {
  HotkeysProvider,
  detectPlatform,
  resolvePlatformHotkey,
  useAppHotkeyList,
  useCustomHotkeys,
  useDefaultHotkeysOptions,
  useFormatForDisplay,
  useHotkey,
  useHotkeyRecorder,
  type AppHotkey,
  type Hotkey,
  type HotkeyRecorderValidationContext,
  type RecorderRejection,
  type RegisteredAppHotkeyListItem,
} from "@tanstack/react-hotkeys";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ADMIN_HOTKEY_IDS, appHotkeys } from "@/lib/hotkeys";
import { cn } from "@/lib/utils";

/** Longest sequence a user can record, such as G then N. */
const MAX_RECORDED_STEPS = 3;
/** A recording saves on Enter, or after this long without another key. */
const RECORDING_IDLE_MS = 1500;
const ACTION_BUTTON_CLASS = "h-8 px-2.5 pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:px-3";

type OpenKeyboardShortcuts = (options?: { customize?: boolean }) => void;

const OpenKeyboardShortcutsContext = createContext<OpenKeyboardShortcuts | null>(null);

/** Lets pages inside the dashboard open the shortcuts dialog that DashboardShell owns. */
export function KeyboardShortcutsOpenerProvider({
  open,
  children,
}: {
  open: OpenKeyboardShortcuts;
  children: ReactNode;
}) {
  return <OpenKeyboardShortcutsContext value={open}>{children}</OpenKeyboardShortcutsContext>;
}

/** Opens the shortcuts dialog, optionally straight into Customize mode. `null` outside the dashboard. */
export function useOpenKeyboardShortcuts() {
  return useContext(OpenKeyboardShortcutsContext);
}

interface KeyboardShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isAdmin: boolean;
  /** Open in Customize mode, with controls to change, remove, and reset each shortcut. */
  customize?: boolean;
}

interface ShortcutGroup {
  name: string;
  items: RegisteredAppHotkeyListItem[];
}

/** Tracks which row is recording, so only one records at a time and Escape cancels it rather than the dialog. */
interface RecordingTracker {
  start: (id: string, stop: () => void) => void;
  end: (id: string) => void;
  stopAll: () => void;
  isRecording: () => boolean;
}

function createRecordingTracker(): RecordingTracker {
  let active: { id: string; stop: () => void } | null = null;
  return {
    start(id, stop) {
      if (active && active.id !== id) active.stop();
      active = { id, stop };
    },
    end(id) {
      if (active?.id === id) active = null;
    },
    stopAll() {
      active?.stop();
      active = null;
    },
    isRecording: () => active !== null,
  };
}

/** The cheat sheet: every app shortcut, grouped, with the user's current bindings. */
export function KeyboardShortcutsDialog({
  open,
  onOpenChange,
  isAdmin,
  customize = false,
}: KeyboardShortcutsDialogProps) {
  const [recording] = useState(createRecordingTracker);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        // Radix sees Escape before the recorder does; while recording, Escape only cancels the recording.
        onEscapeKeyDown={(event) => {
          if (recording.isRecording()) event.preventDefault();
        }}
        className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-h-[min(40rem,calc(100dvh-4rem))] sm:max-w-xl"
      >
        {/* Mounted only while the dialog is open, so its exclusive scope ends when it closes. */}
        <ShortcutsScope>
          <ShortcutsPanel
            isAdmin={isAdmin}
            customizeInitially={customize}
            recording={recording}
            onClose={() => onOpenChange(false)}
          />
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

interface ShortcutsPanelProps {
  isAdmin: boolean;
  customizeInitially: boolean;
  recording: RecordingTracker;
  onClose: () => void;
}

function ShortcutsPanel({ isAdmin, customizeInitially, recording, onClose }: ShortcutsPanelProps) {
  // The page's own `?` is suspended while this dialog owns the keyboard, so the same key closes it here.
  // Paused while a row records, so `?` can be recorded.
  useHotkey(appHotkeys["help.shortcuts"], onClose);
  const headingId = useId();
  const [customizing, setCustomizing] = useState(customizeInitially);
  const [announcement, setAnnouncement] = useState("");
  const toggleButton = useRef<HTMLButtonElement>(null);
  const { customHotkeys, resetCustomHotkeys } = useCustomHotkeys();
  const hasCustomHotkeys = Object.keys(customHotkeys).length > 0;
  const items = useAppHotkeyList().filter((item) => isAdmin || !ADMIN_HOTKEY_IDS.has(item.appHotkey.id));

  function toggleCustomizing() {
    recording.stopAll();
    setAnnouncement("");
    setCustomizing(!customizing);
  }

  function resetAll() {
    recording.stopAll();
    resetCustomHotkeys();
    setAnnouncement("All shortcuts are back to their defaults.");
    // The button is disabled once nothing is customized, so keep focus somewhere useful.
    toggleButton.current?.focus();
  }

  return (
    <>
      <DialogHeader className="border-b px-4 py-4 text-left sm:px-6">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <div className="ml-auto flex items-center gap-3">
            <Button
              ref={toggleButton}
              type="button"
              variant={customizing ? "default" : "outline"}
              size="sm"
              className={ACTION_BUTTON_CLASS}
              aria-pressed={customizing}
              onClick={toggleCustomizing}
            >
              {customizing ? "Done" : "Customize"}
            </Button>
            <DialogClose asChild>
              <Button variant="ghost" size="icon-sm" className="pointer-coarse:size-11" aria-label="Close">
                <XIcon />
              </Button>
            </DialogClose>
          </div>
        </div>
        <DialogDescription>
          {customizing
            ? "Change, remove, or reset any shortcut. Changes are saved in this browser."
            : "Dimmed shortcuts aren't available on this page."}
        </DialogDescription>
      </DialogHeader>
      <div className="min-h-0 space-y-5 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
        {groupShortcuts(items).map((group, index) => (
          <section key={group.name}>
            <h3
              id={`${headingId}-${index}`}
              className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground"
            >
              {group.name}
            </h3>
            <ul aria-labelledby={`${headingId}-${index}`} className="divide-y divide-border/60">
              {customizing
                ? group.items.map((item) => <ShortcutRow key={item.appHotkey.id} item={item} recording={recording} />)
                : mergeAlternates(group.items).map(([item, ...alternates]) => (
                    <ShortcutRow key={item.appHotkey.id} item={item} alternates={alternates} />
                  ))}
            </ul>
          </section>
        ))}
      </div>
      {customizing && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 sm:px-6">
          <p role="status" className="min-w-0 text-xs text-muted-foreground">
            {announcement}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={ACTION_BUTTON_CLASS}
            disabled={!hasCustomHotkeys}
            onClick={resetAll}
          >
            Reset all shortcuts
          </Button>
        </div>
      )}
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

/**
 * Shortcuts in a group that share a name are alternate keys for one action, such as `+`, `=` and
 * Mod+= for Zoom in. Outside Customize mode they share a row; each keeps its own row to rebind.
 */
function mergeAlternates(items: RegisteredAppHotkeyListItem[]): RegisteredAppHotkeyListItem[][] {
  const rows = new Map<string, RegisteredAppHotkeyListItem[]>();
  for (const item of items) {
    const name = item.appHotkey.meta?.name ?? item.appHotkey.id;
    rows.set(name, [...(rows.get(name) ?? []), item]);
  }
  return [...rows.values()];
}

interface ShortcutRowProps {
  item: RegisteredAppHotkeyListItem;
  /** Other shortcuts for the same action, shown on this row outside Customize mode. */
  alternates?: RegisteredAppHotkeyListItem[];
  /** Present in Customize mode: the row shows Change, Remove, and Reset. */
  recording?: RecordingTracker;
}

/** One shortcut, with rebinding controls in Customize mode. */
export function ShortcutRow({ item, alternates = [], recording }: ShortcutRowProps) {
  const { platform } = useDefaultHotkeysOptions();
  if (recording) return <EditableShortcutRow item={item} recording={recording} />;

  const entries = [item, ...alternates];
  const bound = entries.flatMap(({ appHotkey }) => {
    const hotkey = resolvePlatformHotkey(appHotkey.hotkey, platform);
    return hotkey ? [{ id: appHotkey.id, hotkey }] : [];
  });
  const available = entries.some(isAvailable);
  return (
    <li
      data-status={available ? item.status : "inactive"}
      className={cn("flex items-center justify-between gap-3 py-2 text-sm", !available && "opacity-60")}
    >
      <ShortcutName item={item} available={available} customized={entries.some((entry) => entry.isCustom)} />
      {bound.length === 0 ? (
        <ShortcutKeys hotkey={null} />
      ) : (
        <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
          {bound.map(({ id, hotkey }, index) => (
            <Fragment key={id}>
              {index > 0 && <span className="px-0.5 text-xs text-muted-foreground">or</span>}
              <ShortcutKeys hotkey={hotkey} />
            </Fragment>
          ))}
        </span>
      )}
    </li>
  );
}

/** Hotkeys suspended by this dialog's exclusive scope still work once it closes. */
function isAvailable({ status }: RegisteredAppHotkeyListItem) {
  return status === "active" || status === "suspended";
}

interface ShortcutNameProps {
  item: RegisteredAppHotkeyListItem;
  available?: boolean;
  customized?: boolean;
}

function ShortcutName({ item, available = isAvailable(item), customized = item.isCustom }: ShortcutNameProps) {
  const { appHotkey } = item;
  return (
    <div className="min-w-0">
      <p className="font-medium">
        {appHotkey.meta?.name ?? appHotkey.id}
        {!available && <span className="sr-only"> (not available on this page)</span>}
        {customized && (
          <span className="ml-2 inline-block rounded bg-primary/10 px-1.5 py-px align-middle text-[11px] font-medium text-primary">
            Customized
          </span>
        )}
      </p>
      {appHotkey.meta?.description && <p className="text-xs text-muted-foreground">{appHotkey.meta.description}</p>}
    </div>
  );
}

interface RowMessage {
  text: string;
  error?: boolean;
}

function EditableShortcutRow({ item, recording }: { item: RegisteredAppHotkeyListItem; recording: RecordingTracker }) {
  const { appHotkey } = item;
  const id = appHotkey.id;
  const name = appHotkey.meta?.name ?? id;
  const formatForDisplay = useFormatForDisplay();
  const platform = useDefaultHotkeysOptions().platform ?? detectPlatform();
  const currentHotkey = resolvePlatformHotkey(appHotkey.hotkey, platform);
  const { findConflicts, setCustomHotkey, resetCustomHotkey } = useCustomHotkeys();
  const [message, setMessage] = useState<RowMessage | null>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const messageId = useId();

  function describe(hotkey: Hotkey) {
    return formatForDisplay(hotkey, { useSymbols: { modifiers: false }, sequenceSeparator: " then " });
  }

  function finish(next: RowMessage | null) {
    recording.end(id);
    setMessage(next);
    // Escape, Enter, and Backspace leave focus here; Tab moves on from here afterwards.
    changeButton.current?.focus();
  }

  const recorder = useHotkeyRecorder({
    maxSteps: MAX_RECORDED_STEPS,
    idleTimeoutMs: RECORDING_IDLE_MS,
    validate: (hotkey, context) => {
      const typingProblem = typingRuleViolation(appHotkey, context, platform);
      if (typingProblem) return typingProblem;
      const [conflict] = findConflicts(id, hotkey, context);
      return conflict ? `Used by ${hotkeyName(conflict)}` : true;
    },
    onReject: (rejection) => {
      setMessage({ text: rejectionMessage(rejection), error: true });
      // Start over rather than adding the next key to the rejected steps.
      if (rejection.reason === "validation") {
        recorder.stopRecording();
        recorder.startRecording();
      }
    },
    onRecord: (hotkey, context) => {
      const [conflict] = setCustomHotkey(id, hotkey, context);
      finish(
        conflict
          ? { text: `Not saved: used by ${hotkeyName(conflict)}`, error: true }
          : { text: `${name} is now ${describe(hotkey)}.` },
      );
    },
    onCancel: () => finish({ text: "Change cancelled." }),
    onClear: () => {
      setCustomHotkey(id, null);
      finish({ text: `${name} removed.` });
    },
  });

  // A row that unmounts mid-recording (Customize turned off, dialog closed) is no longer recording.
  useEffect(() => () => recording.end(id), [recording, id]);

  function startRecording() {
    recording.start(id, () => {
      recorder.stopRecording();
      setMessage(null);
    });
    setMessage({
      text: `Press the new shortcut for ${name}, or a sequence such as G then N. Enter saves, Escape cancels, Backspace removes a key.`,
    });
    recorder.startRecording();
    // Safari doesn't focus buttons on click; focus returns here when recording ends.
    changeButton.current?.focus();
  }

  function remove() {
    recording.stopAll();
    setCustomHotkey(id, null);
    finish({ text: `${name} removed.` });
  }

  function reset() {
    recording.stopAll();
    const defaultHotkey = resolvePlatformHotkey(appHotkey.defaultHotkey, platform);
    if (defaultHotkey) {
      // Another shortcut may have taken the default since.
      const [conflict] = findConflicts(id, defaultHotkey);
      if (conflict) {
        finish({ text: `Can't reset: ${describe(defaultHotkey)} is used by ${hotkeyName(conflict)}.`, error: true });
        return;
      }
    }
    resetCustomHotkey(id);
    finish({ text: defaultHotkey ? `${name} reset to ${describe(defaultHotkey)}.` : `${name} reset.` });
  }

  const { isRecording } = recorder;

  return (
    <li
      data-status={item.status}
      data-recording={isRecording || undefined}
      className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5 text-sm"
    >
      <div className={cn("min-w-0 flex-1 basis-48", !isAvailable(item) && "opacity-60")}>
        <ShortcutName item={item} />
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 max-sm:w-full max-sm:justify-between">
        {isRecording ? (
          <span className="flex items-center gap-1 rounded-md border border-dashed border-primary px-2 py-1">
            {recorder.steps.length > 0 ? (
              <ShortcutKeys hotkey={recorder.steps} />
            ) : (
              <span className="text-xs text-muted-foreground">Press keys…</span>
            )}
          </span>
        ) : (
          <ShortcutKeys hotkey={currentHotkey} />
        )}
        <div className="flex flex-wrap items-center gap-1">
          <Button
            ref={changeButton}
            type="button"
            variant={isRecording ? "default" : "outline"}
            size="sm"
            className={ACTION_BUTTON_CLASS}
            aria-label={isRecording ? `Cancel changing ${name}` : `Change ${name}`}
            aria-describedby={messageId}
            onClick={isRecording ? recorder.cancelRecording : startRecording}
          >
            {isRecording ? "Cancel" : "Change"}
          </Button>
          {currentHotkey !== null && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={ACTION_BUTTON_CLASS}
              aria-label={`Remove ${name}`}
              disabled={isRecording}
              onClick={remove}
            >
              Remove
            </Button>
          )}
          {item.isCustom && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={ACTION_BUTTON_CLASS}
              aria-label={`Reset ${name} to default`}
              disabled={isRecording}
              onClick={reset}
            >
              Reset
            </Button>
          )}
        </div>
      </div>
      <p
        id={messageId}
        role="status"
        className={cn("w-full text-xs empty:hidden", message?.error ? "text-destructive" : "text-muted-foreground")}
      >
        {message?.text}
      </p>
    </li>
  );
}

function hotkeyName(appHotkey: AppHotkey) {
  return appHotkey.meta?.name ?? appHotkey.id;
}

/**
 * App hotkeys declared with `ignoreInputs: false` fire while typing in a field, so each step needs
 * Ctrl, Alt, or Meta; otherwise typing that letter would trigger the action.
 */
function typingRuleViolation(
  appHotkey: AppHotkey,
  context: HotkeyRecorderValidationContext,
  platform: string,
): string | null {
  if (appHotkey.options?.ignoreInputs !== false) return null;
  const steps = context.kind === "chord" ? [context.parsedChord] : context.parsedSequence;
  if (steps.every((step) => step.ctrl || step.alt || step.meta)) return null;
  const modifiers = platform === "mac" ? "Command, Option, or Control" : "Ctrl or Alt";
  return `This shortcut also works while you type, so it needs ${modifiers}.`;
}

function rejectionMessage(rejection: RecorderRejection): string {
  switch (rejection.reason) {
    case "validation":
    case "conflict": {
      const text = rejection.message ?? "That shortcut is already in use";
      return text.endsWith(".") ? text : `${text}. Try another shortcut.`;
    }
    case "whitespace":
      return "Space can't be part of a shortcut. Try another key.";
    case "alt-graph":
      return "AltGr shortcuts can't be recorded. Try another key.";
    case "missing-code":
      return "That key can't be recorded. Try another key.";
  }
}

function ShortcutKeys({ hotkey }: { hotkey: Hotkey | null }) {
  const formatForDisplay = useFormatForDisplay();
  if (!hotkey) return <span className="shrink-0 text-xs text-muted-foreground">Not set</span>;

  const steps =
    typeof hotkey === "string"
      ? [formatForDisplay(hotkey, { parts: true })]
      : formatForDisplay(hotkey, { parts: true });
  const label = formatForDisplay(hotkey, { useSymbols: { modifiers: false }, sequenceSeparator: " then " });

  return (
    <span className="flex shrink-0 flex-wrap items-center justify-end gap-1">
      <span className="sr-only">{label}</span>
      {steps.map((keys, step) => (
        <Fragment key={step}>
          {step > 0 && (
            <span aria-hidden className="px-0.5 text-xs text-muted-foreground">
              then
            </span>
          )}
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
