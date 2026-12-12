// After a failed submit, bring the first problem into view and put the keyboard
// on it. On a phone the Save button sits at the bottom of a long form while the
// error is at the top, so without this a tap looks like nothing happened.
// Looks for the first invalid field (aria-invalid), announced message
// (role="alert") or field error (data-field-error) inside `root`. Client-only.
export function focusFirstError(root: HTMLElement | null): void {
  if (!root || typeof window === "undefined") return;
  // Wait for React to paint the errors it was just given.
  window.requestAnimationFrame(() => {
    const el = root.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"], [data-field-error]');
    if (!el) return;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
    el.focus({ preventScroll: true });
  });
}
