"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery } from "convex/react";
import { HotkeysProvider, useHotkey } from "@tanstack/react-hotkeys";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ArrowLeft, History, RotateCcw, Eye, Clock, X } from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { appHotkeys } from "@/lib/hotkeys";
import { cn } from "@/lib/utils";

interface VersionHistoryProps {
  noteId: Id<"notes">;
  onClose: () => void;
  onRestore: (versionId: Id<"noteVersions">) => Promise<void>;
  restoring?: boolean;
  restoreDisabled?: boolean;
}

export function VersionHistory(props: VersionHistoryProps) {
  // Owns the keyboard while open, so note and page shortcuts don't act behind it.
  const scope = `version-history-${useId()}`;
  return (
    <HotkeysProvider scope={scope} exclusive>
      <VersionHistoryDialog {...props} scope={scope} />
    </HotkeysProvider>
  );
}

function VersionHistoryDialog({ noteId, onClose, onRestore, restoring = false, restoreDisabled = false, scope }: VersionHistoryProps & { scope: string }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const [previewVersionId, setPreviewVersionId] = useState<Id<"noteVersions"> | null>(null);

  const versions = useQuery(api.versions.listVersions, { noteId }) || [];
  const previewVersion = useQuery(
    api.versions.getVersion,
    previewVersionId ? { id: previewVersionId } : "skip"
  );
  // Note: createVersion is handled in NoteEditor

  // The editor's shortcut is suspended while this owns the keyboard, so the same keys close it here.
  useHotkey(appHotkeys["note.history"], onClose, { scope, enabled: !restoring });
  // A confirmation open on top handles Escape first and prevents it, so only one closes.
  useHotkey("Escape", onClose, { enabled: !restoring, meta: { name: "Close version history" } });

  useEffect(() => {
    // Move focus into the dialog, and back to where it was when it closes.
    const previous = document.activeElement;
    dialogRef.current?.focus({ preventScroll: true });
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  const handleRestore = async () => {
    if (!previewVersion || restoring || restoreDisabled) return;
    await onRestore(previewVersion._id);
  };

  // Placed at the end of the page so it covers the floating phone navigation.
  return createPortal(
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center md:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Version history"
        tabIndex={-1}
        className="outline-none bg-background shadow-xl max-w-4xl w-full h-dvh flex flex-col md:h-[80vh] md:rounded-lg"
      >
        {/* Header */}
        <div className="px-4 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] border-b flex items-center justify-between md:p-4">
          <div className="flex items-center gap-2">
            <History className="h-5 w-5" />
            <h2 className="text-lg font-semibold">Version History</h2>
          </div>
          <Button variant="ghost" size="sm" className="-mr-2 size-10 p-0" onClick={onClose} disabled={restoring} aria-label="Close version history">
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Versions list. Phones show the list, then the chosen version. */}
          <div className={cn("w-full flex-col md:flex md:w-72 md:shrink-0 md:border-r", previewVersionId ? "hidden" : "flex")}>
            <ScrollArea className="min-h-0 flex-1 [&>[data-slot=scroll-area-viewport]>div]:block!">
              {versions.length === 0 ? (
                <div className="p-4 text-center text-muted-foreground">
                  <Clock className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No versions yet</p>
                  <p className="text-xs mt-1">Versions are saved automatically</p>
                </div>
              ) : (
                <div className="p-2 space-y-1">
                  {versions.map((version) => (
                    <button
                      key={version._id}
                      type="button"
                      aria-label={`Preview ${version.title || "Untitled"} version`}
                      aria-pressed={previewVersionId === version._id}
                      disabled={restoring}
                      className={`w-full px-3 py-2.5 md:p-2 text-left rounded-lg cursor-pointer transition-colors ${
                        previewVersionId === version._id
                          ? "bg-primary text-primary-foreground"
                          : "hover:bg-accent"
                      }`}
                      onClick={() => setPreviewVersionId(version._id)}
                    >
                      <div className="font-medium text-sm line-clamp-2 wrap-anywhere">
                        {version.title || "Untitled"}
                      </div>
                      <div className="text-xs opacity-70">
                        {format(new Date(version.createdAt), "MMM d, yyyy HH:mm")}
                      </div>
                      <div className="text-xs opacity-50">
                        {formatDistanceToNow(new Date(version.createdAt), { addSuffix: true })}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </ScrollArea>
          </div>

          {/* Preview pane */}
          <div className={cn("min-w-0 flex-1 flex-col md:flex", previewVersionId ? "flex" : "hidden")}>
            {previewVersionId && (
              <Button
                variant="ghost"
                className="m-1 h-10 self-start md:hidden"
                disabled={restoring}
                onClick={() => setPreviewVersionId(null)}
              >
                <ArrowLeft />
                All versions
              </Button>
            )}
            {previewVersion ? (
              <>
                <div className="p-3 border-b flex items-center justify-between gap-3 bg-muted/50 max-md:border-t max-md:px-4">
                  <div className="min-w-0">
                    <div className="font-medium wrap-anywhere">{previewVersion.title || "Untitled"}</div>
                    <div className="text-xs text-muted-foreground">
                      {format(new Date(previewVersion.createdAt), "MMMM d, yyyy 'at' HH:mm")}
                    </div>
                  </div>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button size="sm" className="shrink-0 max-md:h-10" disabled={restoring || restoreDisabled}>
                        <RotateCcw className="h-4 w-4 mr-1" />
                        {restoring ? "Restoring..." : "Restore"}
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Restore this version?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Your current draft will be saved in version history before this version replaces it.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleRestore} disabled={restoring || restoreDisabled}>
                          Restore Version
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
                <ScrollArea className="min-h-0 flex-1 [&>[data-slot=scroll-area-viewport]>div]:block!">
                  <div className="prose prose-sm max-w-none p-4 wrap-anywhere dark:prose-invert">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>
                      {previewVersion.content || "*No content*"}
                    </ReactMarkdown>
                  </div>
                </ScrollArea>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-muted-foreground">
                <div className="text-center">
                  <Eye className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p>Select a version to preview</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t flex justify-end md:p-4">
          <Button variant="outline" className="max-md:h-10" onClick={onClose} disabled={restoring}>Close</Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
