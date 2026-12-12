"use client";

import { useEffect } from "react";

// A link such as /help#faq-suggestions points at one answer. Open it, so the
// person lands on the answer instead of on a closed question.
export function OpenLinkedAnswer() {
  useEffect(() => {
    const openTarget = () => {
      const id = decodeURIComponent(window.location.hash.slice(1));
      const el = id ? document.getElementById(id) : null;
      if (el instanceof HTMLDetailsElement) el.open = true;
    };
    openTarget();
    window.addEventListener("hashchange", openTarget);
    return () => window.removeEventListener("hashchange", openTarget);
  }, []);
  return null;
}
