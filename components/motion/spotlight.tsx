"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/motion";

// Makes the soft light on a `.hero-spot` block follow the mouse. Render it
// inside the block: it draws nothing, it only tells its parent where the
// pointer is (the --mx / --my values the block's background uses). Touch and
// pen are ignored, so on a phone the light stays where it is; so does it under
// "reduce motion". When the pointer leaves, the light drifts back to its corner.
export function Spotlight() {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!host || prefersReducedMotion()) return;

    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const box = host.getBoundingClientRect();
      host.style.setProperty("--mx", `${Math.round(e.clientX - box.left)}px`);
      host.style.setProperty("--my", `${Math.round(e.clientY - box.top)}px`);
    };
    const leave = () => {
      host.style.removeProperty("--mx");
      host.style.removeProperty("--my");
    };
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerleave", leave);
    return () => {
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
      leave();
    };
  }, []);

  return <span ref={ref} hidden />;
}
