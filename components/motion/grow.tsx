"use client";

import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { EASE, boxStore, canAnimate, growTransform, rememberBox, takeBox, type Box } from "@/lib/motion";

// "Row grows into the page". Leaving a list for one of its items, the item's
// row seems to grow into the page that opens; going back, the page shrinks into
// the list. Two pieces work together:
//   GrowLink   notes where the row (or page header) is at the moment of the tap;
//   GrowTarget on the page that opens, starts life at that noted place and
//              size and eases to its own.
// The note lives a few seconds in the tab's session storage (lib/motion.ts) and
// is used once. Nothing depends on it: no note, an old note, "reduce motion" or
// an older browser simply means the page appears as usual.

function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, width: r.width, height: r.height };
}

export function GrowLink({
  growKey,
  from,
  onClick,
  ...props
}: React.ComponentProps<typeof Link> & {
  // Which page is expected to pick the note up.
  growKey: string;
  // CSS selector of the element to note. Default: the nearest element around
  // the link marked data-grow-from (the link's own row).
  from?: string;
}) {
  return (
    <Link
      {...props}
      onClick={(e) => {
        onClick?.(e);
        // Only a plain click moves this tab to the new page.
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const el = from ? document.querySelector(from) : e.currentTarget.closest("[data-grow-from]");
        if (el) rememberBox(boxStore(), growKey, boxOf(el), Date.now());
      }}
    />
  );
}

export function GrowTarget({
  growKey,
  className,
  children,
}: {
  growKey: string;
  className?: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const from = takeBox(boxStore(), growKey, Date.now());
    if (!from) return;
    // Measure once this draw has fully settled (the framework may still move
    // the scroll position while it finishes), but before anything is painted.
    queueMicrotask(() => {
      const el = ref.current;
      if (!canAnimate(el)) return;
      const start = growTransform(from, boxOf(el));
      if (!start) return;
      el.animate(
        [
          { transformOrigin: "0 0", transform: start },
          { transformOrigin: "0 0", transform: "none" },
        ],
        { duration: 460, easing: EASE },
      );
      // What is inside fades in over the second half, so it is never seen squashed.
      el.querySelectorAll(":scope > * > *").forEach((inner) => {
        inner.animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], { duration: 460 });
      });
    });
  }, [growKey]);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
