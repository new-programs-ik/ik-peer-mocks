// After a failed submit, bring the first problem into view and put the keyboard
// on it. On a phone the Save button sits at the bottom of a long form while the
// error is at the top, so without this a tap looks like nothing happened.
// Looks for the first invalid field (aria-invalid), announced message
// (role="alert") or field error (data-field-error) inside `root`. Client-only.
// That first problem also shakes once, to draw the eye to it (not under
// "reduce motion"; the words saying what to fix are there either way).
import { shake } from "./motion.ts";

// Shake `el` once it can actually be seen: straight away if it is on screen,
// otherwise when the page has glided to it (given up on after two seconds).
function shakeWhenSeen(el: HTMLElement): void {
  if (typeof IntersectionObserver === "undefined") {
    shake(el);
    return;
  }
  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      shake(el);
    },
    { threshold: 0.75 },
  );
  seen.observe(el);
  window.setTimeout(() => seen.disconnect(), 2000);
}

export function focusFirstError(root: HTMLElement | null): void {
  if (!root || typeof window === "undefined") return;
  // Wait for React to paint the errors it was just given.
  window.requestAnimationFrame(() => {
    const el = root.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"], [data-field-error]');
    if (!el) return;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
    el.focus({ preventScroll: true });
    if (!calm) shakeWhenSeen(el);
  });
}
