"use client";

import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useHotkey } from "@tanstack/react-hotkeys";

import { appHotkeys } from "@/lib/hotkeys";

interface GlobalHotkeysProps {
  isAdmin: boolean;
  onOpenShortcuts: () => void;
  /** Left out while the assistant is unavailable. */
  onToggleAssistant?: () => void;
}

/** Dashboard-wide navigation and general shortcuts. The quick switcher's lives in WorkspaceShell. */
export function GlobalHotkeys({ isAdmin, onOpenShortcuts, onToggleAssistant }: GlobalHotkeysProps) {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();

  useHotkey(appHotkeys["assistant.toggle"], () => onToggleAssistant?.(), { enabled: onToggleAssistant !== undefined });
  useHotkey(appHotkeys["nav.notes"], () => router.push("/notes"));
  useHotkey(appHotkeys["nav.canvas"], () => router.push("/canvas"));
  useHotkey(appHotkeys["nav.boards"], () => router.push("/kanban"));
  useHotkey(appHotkeys["nav.trash"], () => router.push("/trash"));
  useHotkey(appHotkeys["nav.account"], () => router.push("/account"));
  useHotkey(appHotkeys["nav.admin"], () => router.push("/admin"), { enabled: isAdmin });
  useHotkey(appHotkeys["nav.back"], () => router.back());
  useHotkey(appHotkeys["nav.forward"], () => router.forward());
  useHotkey(appHotkeys["help.shortcuts"], onOpenShortcuts);
  useHotkey(appHotkeys["theme.toggle"], () => setTheme(resolvedTheme === "dark" ? "light" : "dark"));

  return null;
}
