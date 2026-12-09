"use client";

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ToastMessage {
  id: string;
  type: "success" | "error" | "info";
  title: string;
  description?: string;
  action?: { label: string; onClick: () => void };
}

interface ToastContextType {
  toast: (options: Omit<ToastMessage, "id">) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const removeToast = useCallback((id: string) => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const scheduleRemoval = useCallback((id: string, duration: number) => {
    clearTimeout(timers.current.get(id));
    timers.current.set(id, setTimeout(() => removeToast(id), duration));
  }, [removeToast]);

  useEffect(() => {
    const activeTimers = timers.current;
    return () => {
      activeTimers.forEach(clearTimeout);
      activeTimers.clear();
    };
  }, []);

  const addToast = useCallback(
    (options: Omit<ToastMessage, "id">) => {
      const id = Math.random().toString(36).substring(2, 9);
      const newToast: ToastMessage = { ...options, id };
      setToasts((prev) => [...prev, newToast]);

      scheduleRemoval(id, options.action ? 10000 : 4500);
    },
    [scheduleRemoval]
  );

  const success = useCallback(
    (title: string, description?: string) =>
      addToast({ type: "success", title, description }),
    [addToast]
  );

  const error = useCallback(
    (title: string, description?: string) =>
      addToast({ type: "error", title, description }),
    [addToast]
  );

  const info = useCallback(
    (title: string, description?: string) =>
      addToast({ type: "info", title, description }),
    [addToast]
  );

  return (
    <ToastContext.Provider value={{ toast: addToast, success, error, info }}>
      {children}
      <div
        aria-live="assertive"
        className="fixed inset-x-4 bottom-4 z-50 flex flex-col gap-2 pointer-events-none sm:left-auto sm:w-full sm:max-w-sm"
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className={cn(
                "pointer-events-auto flex items-start gap-3 p-4 rounded-xl border shadow-xl backdrop-blur-md transition-all",
                t.type === "success" &&
                  "bg-card/95 border-emerald-500/40 text-card-foreground shadow-emerald-500/10",
                t.type === "error" &&
                  "bg-card/95 border-destructive/50 text-card-foreground shadow-destructive/10",
                t.type === "info" &&
                  "bg-card/95 border-blue-500/40 text-card-foreground shadow-blue-500/10"
              )}
              onMouseEnter={() => { if (t.action) clearTimeout(timers.current.get(t.id)); }}
              onMouseLeave={() => { if (t.action && !document.activeElement?.closest(`[data-toast-id="${t.id}"]`)) scheduleRemoval(t.id, 10000); }}
              onFocus={() => { if (t.action) clearTimeout(timers.current.get(t.id)); }}
              onBlur={(event) => { if (t.action && !event.currentTarget.contains(event.relatedTarget)) scheduleRemoval(t.id, 10000); }}
              data-toast-id={t.id}
              role="alert"
            >
              {t.type === "success" && (
                <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
              )}
              {t.type === "error" && (
                <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
              )}
              {t.type === "info" && (
                <Info className="h-5 w-5 text-blue-500 shrink-0 mt-0.5" />
              )}

              <div className="flex-1 min-w-0 space-y-0.5">
                <p className="text-sm font-semibold tracking-tight wrap-anywhere">{t.title}</p>
                {t.description && (
                  <p className="text-xs text-muted-foreground leading-relaxed wrap-anywhere">
                    {t.description}
                  </p>
                )}
              </div>

              {t.action && (
                <button
                  type="button"
                  onClick={() => {
                    removeToast(t.id);
                    t.action?.onClick();
                  }}
                  className="rounded-md px-2 py-1 text-sm font-semibold text-primary hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {t.action.label}
                </button>
              )}

              <button
                type="button"
                onClick={() => removeToast(t.id)}
                className="text-muted-foreground hover:text-foreground transition-colors -m-2 shrink-0 p-2.5 rounded-md focus:outline-none"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return context;
}
