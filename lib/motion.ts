// Shared pieces for the motion effects (usability pass, batch 4). The sums are
// pure functions, checked by scripts/checks/motion.check.mts; the few DOM
// helpers at the bottom only run in a browser. No imports, so node can load it.

export const EASE = "cubic-bezier(.2,.8,.2,1)";

// ---- Rolling numbers and the flip board --------------------------------------

export type Slot = { digit: boolean; ch: string };

// "4.6" -> digit, ".", digit. Digits become strips or flaps; the rest is text.
export function digitSlots(text: string): Slot[] {
  return Array.from(text).map((ch) => ({ digit: ch >= "0" && ch <= "9", ch }));
}

export function hasDigits(text: string): boolean {
  return /\d/.test(text);
}

// A strip holds 0-9 stacked; to show a digit it is slid up by that many tenths
// of its height (the value is a percentage for translateY).
export function stripShift(digit: string): number {
  return -Number(digit) * 10 || 0;
}

// ---- Theme reveal -------------------------------------------------------------

// Radius of a circle centred on (x, y) that covers a w x h window: the distance
// to the farthest corner.
export function revealRadius(x: number, y: number, w: number, h: number): number {
  return Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
}

// ---- Row grows into the page --------------------------------------------------

export type Box = { left: number; top: number; width: number; height: number };

// The transform that makes an element sitting at `to` look as if it sat at
// `from` (origin at its top-left corner). Null when `to` has no size.
export function growTransform(from: Box, to: Box): string | null {
  if (to.width <= 0 || to.height <= 0) return null;
  const r = (n: number) => Math.round(n * 1000) / 1000;
  return `translate(${r(from.left - to.left)}px, ${r(from.top - to.top)}px) scale(${r(from.width / to.width)}, ${r(from.height / to.height)})`;
}

// Where the tapped row was is noted for a moment, so the page that opens next
// can grow from it. Used once, only by the page it was meant for, and ignored
// when stale (a slow load should not replay an animation out of the blue).
export const BOX_KEY = "ikpm-grow";
export const BOX_MAX_AGE_MS = 4000;
// Who a note is for: the mock page (from a My Mocks row), or My Mocks (back
// from a mock page).
export const GROW_MOCK_PAGE = "mock-page";
export const GROW_MOCKS_LIST = "mocks-list";

type BoxStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function rememberBox(store: BoxStore | null, key: string, box: Box, nowMs: number): void {
  if (!store) return;
  try {
    store.setItem(
      BOX_KEY,
      JSON.stringify({ key, at: nowMs, left: box.left, top: box.top, width: box.width, height: box.height }),
    );
  } catch {
    // Storage full or blocked: there is simply no animation.
  }
}

export function takeBox(store: BoxStore | null, key: string, nowMs: number): Box | null {
  if (!store) return null;
  try {
    const raw = store.getItem(BOX_KEY);
    if (!raw) return null;
    const n = JSON.parse(raw) as { key?: string; at?: number } & Partial<Box>;
    if (n.key !== key) return null;
    store.removeItem(BOX_KEY);
    if (typeof n.at !== "number" || nowMs - n.at > BOX_MAX_AGE_MS) return null;
    if ([n.left, n.top, n.width, n.height].some((v) => typeof v !== "number")) return null;
    return { left: n.left as number, top: n.top as number, width: n.width as number, height: n.height as number };
  } catch {
    return null;
  }
}

// ---- Lists that glide ---------------------------------------------------------

// How far (px) a card must start from to glide into its new place. 0 = it did
// not move; null = it is new on the page (it fades in instead).
export function glideOffset(beforeTop: number | undefined, afterTop: number): number | null {
  if (beforeTop === undefined) return null;
  const d = beforeTop - afterTop;
  return Math.abs(d) < 1 ? 0 : d;
}

// ---- Browser helpers ----------------------------------------------------------

// True when the person asked their device for less motion (or off the browser).
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || !window.matchMedia) return true;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

// True when this element can be animated from script and motion is wanted.
export function canAnimate(el: Element | null | undefined): el is Element {
  return !!el && typeof el.animate === "function" && !prefersReducedMotion();
}

// A chip that has just been chosen springs once.
export function pop(el: Element | null | undefined): void {
  if (!canAnimate(el)) return;
  el.animate(
    [
      { transform: "scale(0.88)", easing: "ease" },
      { transform: "scale(1.08)", offset: 0.45, easing: "ease" },
      { transform: "scale(0.98)", offset: 0.72, easing: "ease" },
      { transform: "scale(1)" },
    ],
    { duration: 460 },
  );
}

// A field that needs fixing shakes once (the words that say what to do are
// already next to it; the shake only draws the eye).
export function shake(el: Element | null | undefined): void {
  if (!canAnimate(el)) return;
  el.animate(
    [
      { transform: "translateX(0)", easing: "ease" },
      { transform: "translateX(-7px)", offset: 0.15, easing: "ease" },
      { transform: "translateX(6px)", offset: 0.35, easing: "ease" },
      { transform: "translateX(-4px)", offset: 0.55, easing: "ease" },
      { transform: "translateX(3px)", offset: 0.75, easing: "ease" },
      { transform: "translateX(0)" },
    ],
    { duration: 380 },
  );
}

// The page's own storage for the remembered box (null when it is blocked).
export function boxStore(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}
