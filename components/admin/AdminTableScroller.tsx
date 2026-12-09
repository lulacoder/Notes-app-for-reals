"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

interface AdminTableScrollerProps {
  label: string;
  children: ReactNode;
}

/**
 * Scrolls a wide table sideways and marks which sides hold more columns, so frozen columns
 * can cast a shade through `group-data-more-left/scroller` and `group-data-more-right/scroller`.
 */
export function AdminTableScroller({ label, children }: AdminTableScrollerProps) {
  const region = useRef<HTMLDivElement>(null);
  const [moreLeft, setMoreLeft] = useState(false);
  const [moreRight, setMoreRight] = useState(false);

  useEffect(() => {
    const element = region.current;
    if (!element) return;
    function update() {
      if (!element) return;
      setMoreLeft(element.scrollLeft > 1);
      setMoreRight(element.scrollLeft + element.clientWidth < element.scrollWidth - 1);
    }
    const observer = new ResizeObserver(update);
    observer.observe(element);
    if (element.firstElementChild) observer.observe(element.firstElementChild);
    element.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", update);
    };
  }, []);

  // The page scrolls vertically on small screens; the capped height is only for the side-by-side layout.
  return (
    <div className="relative has-[>:focus-visible]:after:pointer-events-none has-[>:focus-visible]:after:absolute has-[>:focus-visible]:after:inset-0 has-[>:focus-visible]:after:z-3 has-[>:focus-visible]:after:ring-2 has-[>:focus-visible]:after:ring-ring has-[>:focus-visible]:after:ring-inset">
      <div
        ref={region}
        role="region"
        aria-label={label}
        tabIndex={0}
        data-more-left={moreLeft || undefined}
        data-more-right={moreRight || undefined}
        className="group/scroller overflow-x-auto overflow-y-hidden overscroll-x-contain outline-none lg:max-h-[32rem] lg:overflow-y-auto"
      >
        {children}
      </div>
    </div>
  );
}
