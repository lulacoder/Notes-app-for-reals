"use client";

import { useEffect, useEffectEvent, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import { useHotkey } from "@tanstack/react-hotkeys";

import { DialogHotkeysScope } from "@/components/DialogHotkeysScope";
import { Brand } from "@/components/marketing/Brand";
import { useSidebarDrawer } from "@/lib/use-sidebar-drawer";
import { cn } from "@/lib/utils";

declare global {
  interface Window {
    CloseWatcher?: new () => { onclose: (() => void) | null; destroy: () => void };
  }
}

interface SidebarDrawerProps {
  /** Whether the drawer is open on phones. Wider screens show the sidebar in place. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Whether swipes move the drawer on this page. */
  swipeable: boolean;
  /** Names the drawer for screen readers. */
  label: string;
  sidebar: ReactNode;
  sidebarClassName?: string;
  /** Hides the sidebar on wider screens. */
  collapsed?: boolean;
  /** Names a scope that owns the keyboard while the drawer is open, so page shortcuts wait. */
  hotkeysScope?: string;
  children: ReactNode;
}

/** A page with a sidebar, which phones show as a drawer that follows the finger. */
export function SidebarDrawer({
  open,
  onOpenChange,
  swipeable,
  label,
  sidebar,
  sidebarClassName,
  collapsed = false,
  hotkeysScope,
  children,
}: SidebarDrawerProps) {
  const { drawerRef, backdropRef, isMobile } = useSidebarDrawer({ open, swipeable, onOpenChange });
  const drawerOpen = isMobile && open;
  const close = () => onOpenChange(false);
  const keyboard = drawerOpen && <DrawerKeyboard drawerRef={drawerRef} onClose={close} />;

  return (
    <div
      data-sidebar-swipe={swipeable || undefined}
      className="flex flex-1 min-w-0 min-h-0 overflow-hidden relative h-full"
    >
      <div
        ref={drawerRef}
        data-mobile-sidebar
        tabIndex={-1}
        inert={isMobile && !drawerOpen}
        role={drawerOpen ? "dialog" : undefined}
        aria-modal={drawerOpen || undefined}
        aria-label={drawerOpen ? label : undefined}
        className={cn(
          "mobile-sidebar fixed inset-y-0 left-0 z-40 flex w-[min(20rem,86vw)] shrink-0 flex-col rounded-r-2xl bg-sidebar pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] shadow-[4px_0_24px_rgb(0_0_0/0.16)] outline-none focus-visible:ring-0! md:relative md:z-30 md:h-full md:min-h-0 md:w-auto md:rounded-none md:p-0 md:shadow-none",
          sidebarClassName,
          collapsed && "md:hidden",
        )}
      >
        <div className="flex h-14 shrink-0 items-center justify-between pl-4 pr-2 md:hidden">
          <Brand />
          <button
            type="button"
            aria-label="Close sidebar"
            onClick={close}
            className="flex size-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-accent"
          >
            <X className="size-5" />
          </button>
        </div>
        {(isMobile || !collapsed) && sidebar}
      </div>
      <button
        ref={backdropRef}
        type="button"
        aria-label="Close sidebar"
        aria-hidden={!drawerOpen}
        tabIndex={-1}
        data-mobile-sidebar-backdrop
        className="mobile-sidebar-backdrop fixed inset-0 z-30 bg-black/50 md:hidden"
        onClick={close}
      />
      {hotkeysScope && keyboard ? <DialogHotkeysScope name={hotkeysScope}>{keyboard}</DialogHotkeysScope> : keyboard}
      <div inert={drawerOpen} className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden">
        {children}
      </div>
    </div>
  );
}

/** Makes the rest of the page inert, such as the header, so focus can't move behind the drawer. */
function isolate(root: HTMLElement | null | undefined) {
  const others: Element[] = [];
  // Menus, dialogs and toasts sit directly in the body, so they keep working.
  for (let element = root; element?.parentElement; element = element.parentElement) {
    if (element.parentElement === document.body) break;
    others.push(
      ...[...element.parentElement.children].filter((other) => other !== element && !other.hasAttribute("inert")),
    );
  }
  others.forEach((other) => other.setAttribute("inert", ""));
  return () => others.forEach((other) => other.removeAttribute("inert"));
}

/** Keeps focus in the open drawer, and closes it from the keyboard or Android's Back button. */
function DrawerKeyboard({ drawerRef, onClose }: { drawerRef: RefObject<HTMLDivElement | null>; onClose: () => void }) {
  const handleClose = useEffectEvent(onClose);

  // Targeted at the drawer, which holds focus while open, so Escape isn't left to its dialog role.
  useHotkey("Escape", onClose, {
    target: drawerRef,
    // Menus opened from the drawer handle their own Escape.
    ignoreDefaultPrevented: true,
    meta: { name: "Close sidebar" },
  });

  useEffect(() => {
    if (!window.CloseWatcher) return;
    // Lets Android's Back button, or a swipe in from the edge, close the drawer instead of leaving the page.
    const watcher = new window.CloseWatcher();
    watcher.onclose = () => handleClose();
    return () => watcher.destroy();
  }, []);

  useEffect(() => {
    const previous = document.activeElement;
    const restore = isolate(drawerRef.current?.parentElement);
    drawerRef.current?.focus({ preventScroll: true });
    return () => {
      // Focus can't return to an element that is still inert.
      restore();
      if (!(previous instanceof HTMLElement)) return;
      // Going back to a text field would pop the phone's keyboard up again.
      const opensKeyboard =
        window.matchMedia("(pointer: coarse)").matches &&
        (previous.isContentEditable || previous.matches("input, textarea"));
      if (!opensKeyboard) previous.focus({ preventScroll: true });
    };
  }, [drawerRef]);

  return null;
}
