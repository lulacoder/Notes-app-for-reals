"use client";

import { useEffect, useEffectEvent, useLayoutEffect, useRef, useSyncExternalStore } from "react";

// Both match the .mobile-sidebar rules in globals.css.
const MOBILE_QUERY = "(width < 48rem)";
const SHADOW_WIDTH = 32;

const LOCK_DISTANCE = 6;
const HORIZONTAL_RATIO = 1.2;
const FLICK_VELOCITY = 0.3; // px per ms
const MAX_VELOCITY = 5;
const VELOCITY_WINDOW = 100; // ms
const SPRING_SPEED = 0.022; // Critically damped, about 300ms to settle.
const FRAME = 1000 / 60;
const LONG_PRESS = 400;

// Fields select text, and kanban drag handles move tasks and columns.
const OWNS_DRAG = "input, textarea, select, [data-rfd-drag-handle-draggable-id]";
const OVERLAY = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

interface Sample {
  x: number;
  time: number;
}

/** Null until the finger has moved far enough to tell. Anything not clearly sideways is a scroll. */
export function lockDirection(dx: number, dy: number): "horizontal" | "vertical" | null {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < LOCK_DISTANCE) return null;
  return Math.abs(dx) >= Math.abs(dy) * HORIZONTAL_RATIO ? "horizontal" : "vertical";
}

/** Finger speed in px per ms. A finger that paused before letting go has no recent samples, so it reads as 0. */
export function releaseVelocity(samples: Sample[], now: number): number {
  const last = samples.at(-1);
  if (!last || now - last.time > VELOCITY_WINDOW) return 0;
  // A slow phone can deliver touches so far apart that only one lands in the window, so always reach back one more.
  const start = samples.findIndex((sample) => now - sample.time <= VELOCITY_WINDOW);
  const first = samples[start === samples.length - 1 ? Math.max(0, start - 1) : start];
  const velocity = (last.x - first.x) / Math.max(1, last.time - first.time);
  return Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, velocity));
}

/** x runs from -width (closed) to 0 (open). A flick wins; a slow release goes to the nearest side. */
export function settlesOpen(x: number, width: number, velocity: number): boolean {
  return Math.abs(velocity) >= FLICK_VELOCITY ? velocity > 0 : x > -width / 2;
}

/** Follows the finger exactly, with resistance once the drawer is fully open. */
export function dragPosition(x: number, width: number): number {
  return x > 0 ? Math.min(SHADOW_WIDTH / 2, x * 0.15) : Math.max(-width, x);
}

/** Spring positions, one per 60Hz frame, starting at the finger's speed and never passing the target. */
export function springPath(from: number, to: number, velocity: number): number[] {
  const distance = from - to;
  const drift = velocity + SPRING_SPEED * distance;
  const path = [from];
  for (let time = FRAME; time < 1000; time += FRAME) {
    const offset = (distance + drift * time) * Math.exp(-SPRING_SPEED * time);
    if (Math.abs(offset) < 0.5 || offset * distance <= 0) break;
    path.push(to + offset);
  }
  path.push(to);
  return path;
}

/** True when a sideways drag belongs to a scroller under the finger instead of the drawer. */
function scrollerOwnsDrag(target: Element, opening: boolean): boolean {
  for (let element: Element | null = target; element; element = element.parentElement) {
    if (element.scrollWidth <= element.clientWidth + 1) continue;
    if (!/auto|scroll/.test(getComputedStyle(element).overflowX)) continue;
    // A row already at its start has nothing left to reveal, so it can open the drawer.
    if (!opening || element.scrollLeft > 0) return true;
  }
  return false;
}

interface Gesture {
  target: Element;
  startX: number;
  startY: number;
  startTime: number;
  samples: Sample[];
  /** The touch caught a moving drawer and is holding it still. */
  holding: boolean;
  /** Set once the gesture is a drawer drag. x = origin + finger position. */
  drag: { origin: number; width: number } | null;
}

function createDrawer(drawer: HTMLElement, backdrop: HTMLElement, onOpenChange: (open: boolean) => void) {
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let open = false;
  let gesture: Gesture | null = null;
  let animations: Animation[] = [];
  let frame = 0;
  let nextX = 0;

  function opacityAt(x: number, width: number) {
    return Math.max(0, Math.min(1, 1 + x / width));
  }

  function place(x: number, width: number) {
    drawer.style.transform = `translate3d(${x}px, 0, 0)`;
    backdrop.style.opacity = String(opacityAt(x, width));
  }

  function clearInlineStyles() {
    cancelAnimationFrame(frame);
    frame = 0;
    drawer.style.removeProperty("transform");
    backdrop.style.removeProperty("opacity");
  }

  function currentX() {
    return new DOMMatrixReadOnly(getComputedStyle(drawer).transform).m41;
  }

  function isMoving() {
    return animations.some((animation) => animation.playState === "running");
  }

  function cancelAnimations() {
    animations.forEach((animation) => animation.cancel());
    animations = [];
  }

  // Stop wherever the drawer is on screen right now.
  function freeze() {
    const x = currentX();
    place(x, drawer.offsetWidth);
    cancelAnimations();
    return x;
  }

  function setState(nextOpen: boolean) {
    open = nextOpen;
    drawer.dataset.state = backdrop.dataset.state = open ? "open" : "closed";
  }

  // The resting place is CSS. The spring plays over it on the compositor, so page work can't make it stutter.
  function settle(nextOpen: boolean, from: number, velocity = 0) {
    gesture = null;
    cancelAnimations();
    clearInlineStyles();
    setState(nextOpen);
    if (reducedMotion.matches) return;
    const width = drawer.offsetWidth;
    const closedX = -width - SHADOW_WIDTH;
    const path = springPath(from, open ? 0 : closedX, velocity).map((x) => Math.max(closedX, x));
    const timing = { duration: (path.length - 1) * FRAME, easing: "linear" };
    animations = [
      drawer.animate(
        path.map((x) => ({ transform: `translate3d(${x}px, 0, 0)` })),
        timing,
      ),
      backdrop.animate(
        path.map((x) => ({ opacity: opacityAt(x, width) })),
        timing,
      ),
    ];
  }

  function moveTo(nextOpen: boolean) {
    if (nextOpen !== open) settle(nextOpen, currentX());
  }

  function release(velocity: number) {
    if (!gesture) return;
    const { drag, samples, holding } = gesture;
    if (!drag) {
      gesture = null;
      if (!holding) return;
      settle(open, currentX());
      // A touch can catch the drawer before the release that moved it was reported.
      onOpenChange(open);
      return;
    }
    const x = dragPosition(drag.origin + samples[samples.length - 1].x, drag.width);
    const nextOpen = settlesOpen(x, drag.width, velocity);
    settle(nextOpen, x, velocity);
    // Let the spring reach the compositor before React renders the new state.
    const started = animations[0]?.ready ?? Promise.resolve();
    void started.then(
      () => {
        if (open === nextOpen) onOpenChange(nextOpen);
      },
      () => {},
    );
  }

  function canStart(target: Element) {
    if (target.closest(OWNS_DRAG)) return false;
    if (open) return drawer.contains(target) || target === backdrop;
    return !document.querySelector(OVERLAY) && !target.closest(".fixed.inset-0");
  }

  // Runs once, when a touch first turns sideways.
  function startDrag(active: Gesture, touch: Touch, time: number) {
    const opening = !open && !isMoving() && !active.holding;
    if (opening) {
      const selection = window.getSelection();
      if (touch.clientX < active.startX) return false;
      if (selection && !selection.isCollapsed) return false;
      if (time - active.startTime > LONG_PRESS && active.target.closest('[contenteditable="true"]')) return false;
    }
    if (scrollerOwnsDrag(active.target, !open)) return false;
    const width = drawer.offsetWidth;
    const x = Math.max(-width, freeze());
    active.drag = { origin: x - touch.clientX, width };
    return true;
  }

  function handleTouchStart(event: TouchEvent) {
    if (event.touches.length > 1) {
      release(0);
      return;
    }
    gesture = null;
    const target = event.target;
    const zoomed = (window.visualViewport?.scale ?? 1) > 1.01;
    if (zoomed || !(target instanceof Element) || !canStart(target)) return;
    const touch = event.touches[0];
    const holding = isMoving() && touch.clientX <= drawer.getBoundingClientRect().right;
    if (holding) freeze();
    gesture = {
      target,
      startX: touch.clientX,
      startY: touch.clientY,
      startTime: event.timeStamp,
      samples: [{ x: touch.clientX, time: event.timeStamp }],
      holding,
      drag: null,
    };
  }

  function handleTouchMove(event: TouchEvent) {
    if (!gesture || event.touches.length !== 1) return;
    const touch = event.touches[0];
    if (!gesture.drag) {
      const direction = lockDirection(touch.clientX - gesture.startX, touch.clientY - gesture.startY);
      if (!direction) return;
      // Not cancelable means the browser is already scrolling.
      if (direction === "vertical" || !event.cancelable || !startDrag(gesture, touch, event.timeStamp)) {
        release(0);
        return;
      }
    }
    if (event.cancelable) event.preventDefault();
    gesture.samples.push({ x: touch.clientX, time: event.timeStamp });
    if (gesture.samples.length > 20) gesture.samples.shift();
    const { origin, width } = gesture.drag!;
    nextX = dragPosition(origin + touch.clientX, width);
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      place(nextX, width);
    });
  }

  function handleTouchEnd(event: TouchEvent) {
    if (!gesture) return;
    // A drag must not also click what it started on, nor what sits under a drawer caught while closing.
    if (event.cancelable && (gesture.drag || (gesture.holding && !open))) event.preventDefault();
    release(releaseVelocity(gesture.samples, event.timeStamp));
  }

  function handleTouchCancel() {
    release(0);
  }

  function listen() {
    document.addEventListener("touchstart", handleTouchStart, { passive: true });
    document.addEventListener("touchmove", handleTouchMove, { passive: false });
    document.addEventListener("touchend", handleTouchEnd, { passive: false });
    document.addEventListener("touchcancel", handleTouchCancel);
    return () => {
      release(0);
      document.removeEventListener("touchstart", handleTouchStart);
      document.removeEventListener("touchmove", handleTouchMove);
      document.removeEventListener("touchend", handleTouchEnd);
      document.removeEventListener("touchcancel", handleTouchCancel);
    };
  }

  function destroy() {
    gesture = null;
    cancelAnimations();
    clearInlineStyles();
    delete drawer.dataset.state;
    delete backdrop.dataset.state;
  }

  setState(false);
  return { moveTo, listen, destroy };
}

function subscribeToMobile(onChange: () => void) {
  const query = window.matchMedia(MOBILE_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

interface SidebarDrawerOptions {
  open: boolean;
  /** Whether swipes move the drawer on this page. */
  swipeable: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Makes the sidebar a draggable drawer on phones. On wider screens it does nothing. */
export function useSidebarDrawer({ open, swipeable, onOpenChange }: SidebarDrawerOptions) {
  const drawerRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLButtonElement>(null);
  const controller = useRef<ReturnType<typeof createDrawer> | null>(null);
  const isMobile = useSyncExternalStore(
    subscribeToMobile,
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
  const handleOpenChange = useEffectEvent(onOpenChange);

  useLayoutEffect(() => {
    if (!isMobile || !drawerRef.current || !backdropRef.current) return;
    const drawer = createDrawer(drawerRef.current, backdropRef.current, (next) => handleOpenChange(next));
    controller.current = drawer;
    return () => {
      controller.current = null;
      drawer.destroy();
    };
  }, [isMobile]);

  useLayoutEffect(() => {
    controller.current?.moveTo(open);
  }, [isMobile, open]);

  useEffect(() => {
    if (swipeable) return controller.current?.listen();
  }, [isMobile, swipeable]);

  return { drawerRef, backdropRef, isMobile };
}
