"use client";

import { useEffect } from "react";
import { EASE, prefersReducedMotion } from "@/lib/motion";

// Makes <details data-smooth> elements on the page slide open and closed. The
// markup stays plain <details>/<summary>, so it works with no JavaScript, with
// the keyboard and with "find in page"; this only adds the slide. Each one
// needs its answer wrapped in an element marked data-smooth-body (with no
// padding of its own: put the padding on what is inside).
// Render once on a page that has such elements; it draws nothing itself.
export function SmoothDetails() {
  useEffect(() => {
    // The slide in progress for each element, so a second tap can take over.
    const running = new WeakMap<HTMLDetailsElement, Animation>();

    function onClick(e: MouseEvent) {
      const summary = (e.target as Element | null)?.closest?.("summary");
      const details = summary?.parentElement;
      if (!(details instanceof HTMLDetailsElement) || !details.hasAttribute("data-smooth")) return;
      const body = details.querySelector<HTMLElement>(":scope > [data-smooth-body]");
      // Nothing to slide, or motion not wanted: let the browser toggle it.
      if (!body || typeof body.animate !== "function" || prefersReducedMotion()) return;

      e.preventDefault();
      const closing = details.open && !details.hasAttribute("data-closing");
      // Where the slide starts: the height right now (mid-slide if interrupted).
      const from = details.open ? body.getBoundingClientRect().height : 0;
      running.get(details)?.cancel();

      if (closing) details.setAttribute("data-closing", "");
      else details.removeAttribute("data-closing");
      details.open = true;
      const to = closing ? 0 : body.scrollHeight;

      body.style.overflow = "hidden";
      const anim = body.animate(
        [
          { height: `${from}px`, opacity: closing ? 1 : 0.4 },
          { height: `${to}px`, opacity: closing ? 0.4 : 1 },
        ],
        { duration: closing ? 260 : 340, easing: EASE },
      );
      running.set(details, anim);
      anim.addEventListener("finish", () => {
        // A newer slide has taken over: this one has nothing left to tidy up.
        if (running.get(details) !== anim) return;
        body.style.overflow = "";
        if (closing) {
          details.open = false;
          details.removeAttribute("data-closing");
        }
        running.delete(details);
      });
    }

    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return null;
}
