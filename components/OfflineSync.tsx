"use client";

import { useEffect, useState } from "react";
import { useConvex, useConvexAuth, useConvexConnectionState } from "convex/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { resolveRecoveredDraft, offlineOwner, setOfflineOwner } from "@/lib/offline-notes";
import { syncOfflineNotes, type DraftConflict } from "@/lib/offline-sync";
import { stripHtmlToText } from "@/lib/html-utils";
import { useOffline } from "@/lib/use-offline";

export function OfflineSync({ owner }: { owner: string }) {
  const client = useConvex();
  const { isAuthenticated } = useConvexAuth();
  const { isWebSocketConnected } = useConvexConnectionState();
  const [attempt, setAttempt] = useState(0);
  const [conflicts, setConflicts] = useState<DraftConflict[]>([]);
  const [failed, setFailed] = useState(false);
  const [conflictIndex, setConflictIndex] = useState(0);
  const offline = useOffline();

  useEffect(() => {
    setOfflineOwner(owner);
    function checkAccount() {
      if (offlineOwner() !== owner) window.location.reload();
    }
    window.addEventListener("storage", checkAccount);
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      const build = process.env.NEXT_PUBLIC_OFFLINE_BUILD ?? "local";
      void navigator.serviceWorker.register(`/sw.js?build=${encodeURIComponent(build)}`).catch(console.error);
    }
    return () => window.removeEventListener("storage", checkAccount);
  }, [owner]);

  useEffect(() => {
    function retryReleased() {
      setAttempt((n) => n + 1);
    }
    window.addEventListener("noteworthy:draft-released", retryReleased);
    return () => window.removeEventListener("noteworthy:draft-released", retryReleased);
  }, []);

  useEffect(() => {
    if (!isAuthenticated || !isWebSocketConnected || !window.indexedDB || offlineOwner() !== owner) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    void syncOfflineNotes(client, owner)
      .then((result) => {
        if (cancelled) return;
        setConflicts(result.conflicts);
        setFailed(result.failed);
        if (result.failed || result.busy) timer = setTimeout(() => setAttempt((n) => n + 1), 15000);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isAuthenticated, isWebSocketConnected, owner, client, attempt]);

  const current = Math.min(conflictIndex, conflicts.length - 1);
  const conflict = conflicts[current];
  async function resolve(keepLocal: boolean) {
    if (!conflict || offlineOwner() !== owner) return;
    try {
      await resolveRecoveredDraft(conflict.draft, keepLocal ? conflict.remote : null);
      setConflicts((items) => items.filter((item) => item !== conflict));
      setAttempt((n) => n + 1);
    } catch {
      setFailed(true);
    }
  }
  if (conflict)
    return (
      <section role="alert" className="max-h-[70dvh] shrink-0 overflow-y-auto border-b bg-background p-3 text-sm">
        <div className="flex items-start gap-2">
          <strong className="min-w-0 flex-1 py-1.5 wrap-anywhere">{conflict.draft.text.title || "Untitled"}</strong>
          {conflicts.length > 1 && (
            <div className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
              <span aria-live="polite">
                {current + 1} of {conflicts.length}
              </span>
              <Button
                size="icon"
                variant="ghost"
                className="size-9"
                aria-label="Previous note to review"
                disabled={current === 0}
                onClick={() => setConflictIndex(current - 1)}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="size-9"
                aria-label="Next note to review"
                disabled={current === conflicts.length - 1}
                onClick={() => setConflictIndex(current + 1)}
              >
                <ChevronRight className="size-4" />
              </Button>
            </div>
          )}
        </div>
        <p className="text-muted-foreground">
          {conflict.remote
            ? "This note also changed on another device."
            : "This note is no longer available. You can copy your offline writing here."}
        </p>
        <details>
          <summary className="py-2">Review offline writing</summary>
          <p className="max-h-48 overflow-auto whitespace-pre-wrap wrap-anywhere">
            {stripHtmlToText(conflict.draft.text.content)}
          </p>
        </details>
        {conflict.remote && (
          <details>
            <summary className="py-2">Review synced writing</summary>
            <strong className="wrap-anywhere">{conflict.remote.title}</strong>
            <p className="max-h-48 overflow-auto whitespace-pre-wrap wrap-anywhere">
              {stripHtmlToText(conflict.remote.content)}
            </p>
          </details>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          {conflict.remote && (
            <Button size="sm" className="max-sm:h-10" onClick={() => void resolve(true)}>
              Keep offline version
            </Button>
          )}
          <Button size="sm" variant="outline" className="max-sm:h-10" onClick={() => void resolve(false)}>
            {conflict.remote ? "Use synced version" : "Discard recovered draft"}
          </Button>
        </div>
      </section>
    );
  if (offline)
    return (
      // A document navigation lets the service worker serve the offline shell.
      // eslint-disable-next-line @next/next/no-html-link-for-pages
      <a className="block bg-muted p-2 text-center text-sm underline" href="/offline">
        Open offline notes
      </a>
    );
  if (failed)
    return (
      <button className="p-2 text-sm" onClick={() => setAttempt((n) => n + 1)}>
        Offline sync failed. Retry
      </button>
    );
  return null;
}
