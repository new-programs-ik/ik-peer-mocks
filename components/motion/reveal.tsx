"use client";

import { useLayoutEffect, useRef } from "react";
import { EASE, canAnimate } from "@/lib/motion";

// Something that appears in the page in answer to a tap (an "are you sure?"
// step, a form) slides open instead of popping in: it grows from nothing to
// its own height while fading in. Purely visual; with "reduce motion" on, or in
// a browser that can't, it is simply there.
export function Reveal({ className, children }: { className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  // Before the first paint, so the full-height box is never seen first.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!canAnimate(el)) return;
    const height = el.offsetHeight;
    if (height === 0) return;
    el.style.overflow = "hidden";
    const anim = el.animate(
      [
        { height: "0px", opacity: 0 },
        { height: `${height}px`, opacity: 1 },
      ],
      { duration: 320, easing: EASE },
    );
    const done = () => {
      el.style.overflow = "";
    };
    anim.addEventListener("finish", done);
    anim.addEventListener("cancel", done);
    return () => anim.cancel();
  }, []);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
