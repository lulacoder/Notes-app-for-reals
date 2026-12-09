"use client";

import { useMemo, useSyncExternalStore, type ReactNode } from "react";
import {
  HotkeysProvider,
  type CustomHotkeys,
  type HotkeyPlatform,
  type HotkeysProviderOptions,
} from "@tanstack/react-hotkeys";

import { appHotkeys } from "@/lib/hotkeys";

export const CUSTOM_HOTKEYS_STORAGE_KEY = "noteworthy-custom-hotkeys";

interface KeyboardShortcutsProviderProps {
  children: ReactNode;
  /** The user's platform from the request, so server-rendered labels match after hydration. */
  platform?: HotkeyPlatform;
}

function subscribe(onChange: () => void) {
  // Another tab changed its shortcuts.
  function handleStorage(event: StorageEvent) {
    if (event.key === null || event.key === CUSTOM_HOTKEYS_STORAGE_KEY) onChange();
  }
  window.addEventListener("storage", handleStorage);
  return () => window.removeEventListener("storage", handleStorage);
}

function getSnapshot(): string | null {
  try {
    return localStorage.getItem(CUSTOM_HOTKEYS_STORAGE_KEY);
  } catch {
    return null;
  }
}

// `undefined` until hydration, which tells the provider saved shortcuts are still loading.
function getServerSnapshot(): string | null | undefined {
  return undefined;
}

function parseCustomHotkeys(saved: string | null): CustomHotkeys {
  if (!saved) return {};
  try {
    const value: unknown = JSON.parse(saved);
    // The provider drops unknown ids and invalid hotkeys itself.
    return value && typeof value === "object" && !Array.isArray(value) ? (value as CustomHotkeys) : {};
  } catch {
    return {};
  }
}

function saveCustomHotkeys(customHotkeys: CustomHotkeys) {
  try {
    localStorage.setItem(CUSTOM_HOTKEYS_STORAGE_KEY, JSON.stringify(customHotkeys));
  } catch {
    // Custom shortcuts still apply for this visit when storage is blocked.
  }
}

/**
 * Declares the app's shortcuts, applies the user's saved bindings, and sets the defaults
 * for every hotkey in the dashboard.
 */
export function KeyboardShortcutsProvider({ children, platform }: KeyboardShortcutsProviderProps) {
  const saved = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const customHotkeys = useMemo(
    () => (saved === undefined ? undefined : parseCustomHotkeys(saved)),
    [saved],
  );
  const defaultOptions = useMemo<HotkeysProviderOptions>(
    () => ({
      platform,
      // Skip key presses another handler already acted on and prevented, so one press never
      // runs two actions: Radix closes its menus and popovers on Escape before our hotkeys
      // see it, and its menus prevent arrow keys even with modifiers held.
      hotkey: { ignoreDefaultPrevented: true },
    }),
    [platform],
  );

  return (
    <HotkeysProvider
      appHotkeys={appHotkeys}
      customHotkeys={customHotkeys}
      onCustomHotkeysChange={saveCustomHotkeys}
      defaultOptions={defaultOptions}
    >
      {children}
    </HotkeysProvider>
  );
}
