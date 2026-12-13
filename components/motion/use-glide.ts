"use client";

import { useCallback, useLayoutEffect, useRef } from "react";
import { EASE, glideOffset, prefersReducedMotion } from "@/lib/motion";

// Lists that glide. When a list is about to change its order (new cards
// arriving and being sorted in), call `snapshot()` just before the change:
// after React has drawn the new order, every card that is now somewhere else
// glides there from where it was, instead of jumping. Cards new to the page are
// left alone (they fade in by themselves).
//
// Put `ref` on an element around the list and `data-glide="<stable id>"` on
// each card. Positions are measured from that element, so scrolling the page
// in between does not count as a move.
// Where each card sits, measured from the top of `root`.
function tops(root: HTMLElement): Map<string, number> {
  const rootTop = root.getBoundingClientRect().top;
  const m = new Map<string, number>();
  root.querySelectorAll<HTMLElement>("[data-glide]").forEach((el) => {
    m.set(el.dataset.glide ?? "", el.getBoundingClientRect().top - rootTop);
  });
  return m;
}

export function useGlide<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const before = useRef<Map<string, number> | null>(null);

  const snapshot = useCallback(() => {
    before.current = ref.current && !prefersReducedMotion() ? tops(ref.current) : null;
  }, []);

  // After every draw: if a snapshot is waiting, play it (once) before the paint.
  useLayoutEffect(() => {
    const root = ref.current;
    const was = before.current;
    if (!root || !was) return;
    before.current = null;
    const now = tops(root);
    root.querySelectorAll<HTMLElement>("[data-glide]").forEach((el) => {
      if (typeof el.animate !== "function") return;
      const id = el.dataset.glide ?? "";
      const from = glideOffset(was.get(id), now.get(id) ?? 0);
      if (from) {
        el.animate([{ transform: `translateY(${from}px)` }, { transform: "translateY(0)" }], {
          duration: 460,
          easing: EASE,
        });
      }
    });
  });

  return { ref, snapshot };
}
