"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { prefersReducedMotion } from "@/lib/motion";
import {
  TOURS,
  TOUR_START_EVENT,
  TOUR_STORE_KEY,
  firstVisit,
  holeFor,
  pickTour,
  placeCard,
  pointAt,
  readMemory,
  remember,
  scrollNeeded,
  toursFor,
  usableSteps,
  withName,
  type Rect,
  type TourKey,
  type TourPicture,
  type TourStep,
} from "@/lib/tours";
import { TourCard } from "./tour-card";

// Runs the page tours. Sits once in the app frame (components/nav/app-shell),
// outside the page itself, and knows from the address which tour a page has. The
// frame gives it a new key on every page, so leaving a page ends its tour.
//   - First visit: Home's tour opens by itself (until the first mock is done);
//     every other page offers its tour in a corner card. A mock's page has two
//     tours (booked, finished); the one about what is on the page is used.
//   - "Show me around" (show-me-around.tsx) asks for it with an event.
//   - While a tour runs, the page is dimmed except for the thing the card is
//     about. That thing stays usable: type in the field, tap the chip.
// The words, the rules and the sums are in lib/tours.ts.

type Shown = { step: TourStep; picture: TourPicture | null };
type Run = { key: TourKey; shown: Shown[]; i: number };
type Note = { kind: "offer" | "hint" | "empty"; key: TourKey | null; tips: number };

const NARROW = 768; // below this the sidebar is gone and the phone bars show

// The element that carries a mark, if it is showing. The menu is drawn twice
// (sidebar and phone tabs) and only one of the two shows.
function findMark(name: string): HTMLElement | null {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)) {
    if (el.getClientRects().length > 0) return el;
  }
  return null;
}
const has = (name: string) => findMark(name) !== null;

// The height of a bar that stays at the top of the screen (the phone top bar of
// the frame), so a highlighted thing is never left under it.
function topBarHeight(): number {
  const bar = document.querySelector<HTMLElement>("header.sticky");
  return bar && bar.getClientRects().length > 0 ? bar.offsetHeight : 0;
}

// What was seen is kept in this browser. If storage is blocked, it is kept
// until the page is closed, so a tour never opens again and again.
let memoryOnly: string | null = null;
function readStore(): string | null {
  try {
    return window.localStorage.getItem(TOUR_STORE_KEY) ?? memoryOnly;
  } catch {
    return memoryOnly;
  }
}
function note(who: string, add: { seen?: string; hinted?: boolean }) {
  memoryOnly = remember(readStore(), who, add);
  try {
    window.localStorage.setItem(TOUR_STORE_KEY, memoryOnly);
  } catch {
    // Blocked or full: memoryOnly still has it.
  }
}

export function TourHost({
  pathname,
  firstName,
  who,
}: {
  pathname: string;
  firstName: string | null;
  // Whose tours these are (a piece of the learner id), for what was seen.
  who: string;
}) {
  const [run, setRun] = useState<Run | null>(null);
  const [aside, setAside] = useState<Note | null>(null);
  const corner = run ? null : aside;

  const layerRef = useRef<HTMLDivElement>(null);
  const dimRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const cornerRef = useRef<HTMLParagraphElement>(null);
  const cameFrom = useRef<HTMLElement | null>(null);

  const start = useCallback(() => {
    // Still loading, or a page without its usual content (such as the post page
    // at the limit of three requests): say so instead of doing nothing.
    const key = pickTour(toursFor(pathname), has);
    if (!key) {
      setAside({ kind: "empty", key: null, tips: 0 });
      return;
    }
    const { steps } = TOURS[key];
    cameFrom.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    note(who, { seen: key });
    setAside(null);
    setRun({
      key,
      i: 0,
      shown: usableSteps(steps, has).map((step) => ({ step, picture: pointAt(step, has).picture })),
    });
  }, [pathname, who]);

  // "Show me around".
  useEffect(() => {
    window.addEventListener(TOUR_START_EVENT, start);
    return () => window.removeEventListener(TOUR_START_EVENT, start);
  }, [start]);

  // First visit to a page with a tour. The page may still be loading, so look
  // twice a second (for at most 20 seconds) until one of its tours is about
  // what is on it; then open or offer that one, unless it was seen before.
  useEffect(() => {
    const keys = toursFor(pathname);
    if (keys.length === 0) return;
    let looks = 0;
    const timer = window.setInterval(() => {
      if (++looks > 40) {
        window.clearInterval(timer);
        return;
      }
      const key = pickTour(keys, has);
      if (!key) return;
      window.clearInterval(timer);
      if (readMemory(readStore(), who).seen.includes(key)) return;
      const what = firstVisit(TOURS[key], has);
      if (what === "open") start();
      else if (what === "offer") setAside({ kind: "offer", key, tips: usableSteps(TOURS[key].steps, has).length });
    }, 500);
    return () => window.clearInterval(timer);
  }, [pathname, who, start]);

  // The first time a tour or an offer is closed, show where to find it again:
  // beside the button, so only while the button is on the screen (the profile
  // form's top bar scrolls away); otherwise the next time.
  const hint = useCallback(() => {
    if (readMemory(readStore(), who).hinted) return;
    const b = findMark("around")?.getBoundingClientRect();
    if (!b || b.bottom < 0 || b.top > window.innerHeight) return;
    note(who, { hinted: true });
    setAside({ kind: "hint", key: null, tips: 0 });
  }, [who]);

  const close = useCallback(() => {
    setRun(null);
    setAside(null);
    if (cameFrom.current?.isConnected) cameFrom.current.focus({ preventScroll: true });
    hint();
  }, [hint]);

  const go = useCallback((by: number) => {
    setRun((r) => (r && r.i + by >= 0 && r.i + by < r.shown.length ? { ...r, i: r.i + by } : r));
  }, []);

  const step = run ? run.shown[run.i].step : null;

  // Put the highlight and the card in place, and keep them there.
  useLayoutEffect(() => {
    const layer = layerRef.current;
    const dim = dimRef.current;
    const ring = ringRef.current;
    const card = cardRef.current;
    if (!step || !layer || !dim || !ring || !card) return;
    // Spare room at the end of the page, so even the last thing on it can be
    // scrolled clear of the card (.tour-on in globals.css).
    document.documentElement.classList.add("tour-on");

    const target = () => {
      const { name } = pointAt(step, has);
      return name ? findMark(name) : null;
    };
    // The thing this step points at, as the step opens.
    const el = target();
    // It went away while the step was showing: the person used it (raised the
    // hand, hid the list). The tour gets out of the way of what happened next.
    const gone = () => {
      setRun(null);
      hint();
    };
    // `shift`: how far the page is about to scroll, so the highlight goes
    // straight to where the thing will be.
    const place = (glide: boolean, shift = 0) => {
      const view = { width: layer.clientWidth, height: layer.clientHeight };
      const size = { width: card.offsetWidth, height: card.offsetHeight };
      const now = target();
      if (el && !now) {
        gone();
        return;
      }
      let hole: Rect | null = null;
      if (now) {
        const b = now.getBoundingClientRect();
        hole = holeFor({ left: b.left, top: b.top - shift, width: b.width, height: b.height }, view);
      }
      layer.toggleAttribute("data-glide", glide);
      const h = hole ?? { left: view.width / 2, top: view.height / 2, width: 0, height: 0 };
      const r = h.left + h.width;
      const btm = h.top + h.height;
      dim.style.clipPath =
        "polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, " +
        `${h.left}px ${h.top}px, ${h.left}px ${btm}px, ${r}px ${btm}px, ${r}px ${h.top}px, ${h.left}px ${h.top}px)`;
      ring.style.cssText = `left:${h.left}px;top:${h.top}px;width:${h.width}px;height:${h.height}px`;
      ring.hidden = !hole;
      const at = placeCard({ hole, card: size, view, narrow: view.width < NARROW, side: step.side });
      card.style.transform = `translate(${at.x}px, ${at.y}px)`;
    };

    // Scroll only when the thing and its card don't both fit as they are.
    let shift = 0;
    if (el && !step.fixed) {
      const b = el.getBoundingClientRect();
      const narrow = layer.clientWidth < NARROW;
      const want = scrollNeeded({
        target: { left: b.left, top: b.top, width: b.width, height: b.height },
        card: { width: card.offsetWidth, height: card.offsetHeight },
        view: { width: layer.clientWidth, height: layer.clientHeight },
        topBar: narrow ? topBarHeight() : 0,
      });
      const room = document.documentElement.scrollHeight - layer.clientHeight - window.scrollY;
      shift = Math.min(Math.max(want, -window.scrollY), Math.max(0, room));
    }
    place(true, shift);
    if (shift !== 0) window.scrollBy({ top: shift, behavior: prefersReducedMotion() ? "instant" : "smooth" });

    // While the page glides there, let the highlight glide too. After that it
    // sticks to the thing: when the page scrolls, or the thing grows (a free
    // time was added), it follows at once.
    let settled = false;
    const settle = () => {
      settled = true;
      place(false);
    };
    const follow = () => {
      if (settled) place(false);
    };
    const timer = window.setTimeout(settle, shift === 0 ? 450 : 1000);
    window.addEventListener("scrollend", settle);
    window.addEventListener("scroll", follow, { passive: true });
    window.addEventListener("resize", follow);
    const watch = new ResizeObserver(follow);
    watch.observe(card);
    if (el) watch.observe(el);
    // The page changes under the tour (a card swaps to its next state): check
    // that the thing is still there.
    const changes = new MutationObserver(() => {
      if (el && !target()) gone();
    });
    changes.observe(document.body, { childList: true, subtree: true });

    card.querySelector<HTMLElement>("[data-tour-title]")?.focus({ preventScroll: true });

    return () => {
      document.documentElement.classList.remove("tour-on");
      window.clearTimeout(timer);
      window.removeEventListener("scrollend", settle);
      window.removeEventListener("scroll", follow);
      window.removeEventListener("resize", follow);
      watch.disconnect();
      changes.disconnect();
    };
  }, [step, hint]);

  // Keys and focus. Escape always closes. Arrows and Tab belong to the card only
  // while the focus is in it (someone may be typing in the highlighted field).
  useEffect(() => {
    if (!step) return;
    let tabbing = false;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Tab") {
        tabbing = true; // until the focus has moved, which happens at once
        window.setTimeout(() => (tabbing = false));
      }
      if (e.key === "Escape") {
        e.preventDefault();
        close();
        return;
      }
      const card = cardRef.current;
      if (!card || !card.contains(document.activeElement)) return;
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "Tab") {
        const buttons = Array.from(card.querySelectorAll<HTMLElement>("button")).filter((b) => b.getClientRects().length > 0);
        const first = buttons[0];
        const last = buttons[buttons.length - 1];
        const on = document.activeElement;
        if (e.shiftKey && (on === first || !buttons.includes(on as HTMLElement))) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && on === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };
    // The focus landed on something dimmed. With Tab, out of the highlighted
    // field: on to the card. Put there by the page (it found a mistake in the
    // form): the person is needed there, so the tour gets out of the way.
    const onFocus = (e: FocusEvent) => {
      const to = e.target as Node;
      const card = cardRef.current;
      const { name } = pointAt(step, has);
      if (card?.contains(to) || to === cameFrom.current || (name && findMark(name)?.contains(to))) return;
      if (tabbing) card?.querySelector<HTMLElement>("[data-tour-title]")?.focus({ preventScroll: true });
      else setRun(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocus);
    };
  }, [step, close, go]);

  // The offer sits over the end of the page, so give that some spare room too.
  const offered = corner?.kind === "offer";
  useEffect(() => {
    if (!offered) return;
    document.documentElement.classList.add("tour-offered");
    return () => document.documentElement.classList.remove("tour-offered");
  }, [offered]);

  // The small note beside "Show me around": to the right of the button, or under
  // it when there is no room there (phones, and top bars where the button sits
  // near the right edge); taken away after a few seconds.
  const noteKind = corner && corner.kind !== "offer" ? corner.kind : null;
  useLayoutEffect(() => {
    const el = cornerRef.current;
    if (!noteKind || !el) return;
    const b = findMark("around")?.getBoundingClientRect();
    if (b) {
      const roomRight = window.innerWidth - (b.right + 10 + el.offsetWidth) - 8;
      if (window.innerWidth < NARROW || roomRight < 0) {
        el.style.cssText = `right:${Math.max(8, Math.round(window.innerWidth - b.right))}px;top:${Math.round(b.bottom + 8)}px`;
      } else {
        el.style.cssText = `left:${Math.round(b.right + 10)}px;top:${Math.round(b.top)}px`;
      }
    }
    const timer = window.setTimeout(() => setAside(null), 6000);
    return () => window.clearTimeout(timer);
  }, [noteKind]);

  if (run && step) {
    const { picture } = run.shown[run.i];
    return (
      <div ref={layerRef} className="tour-layer">
        <div ref={dimRef} className="tour-dim" />
        <div ref={ringRef} className="tour-ring" />
        <div ref={cardRef} className={`tour-card ${step.welcome ? "max-w-[420px]" : "max-w-[340px]"}`}>
          <TourCard
            key={run.i}
            step={step}
            title={withName(step.title, firstName)}
            picture={picture}
            index={run.i}
            count={run.shown.length}
            onNext={() => go(1)}
            onBack={() => go(-1)}
            onClose={close}
          />
        </div>
      </div>
    );
  }

  if (corner?.kind === "offer" && corner.key) {
    const key = corner.key;
    return (
      <section
        aria-label="Tour of this page"
        className="animate-rise fixed inset-x-3 bottom-20 z-40 rounded-md border border-border bg-surface p-4 shadow-pop md:inset-x-auto md:bottom-6 md:right-6 md:w-80"
      >
        <h2 className="font-display text-base font-semibold text-foreground">{TOURS[key].ask}</h2>
        <p className="mt-0.5 text-sm text-muted">
          {corner.tips === 1 ? "One quick tip shows how it works." : `${corner.tips} quick tips show how it works.`}
        </p>
        <div className="mt-3 flex items-center gap-2">
          <Button type="button" size="sm" onClick={start}>
            Show me
          </Button>
          <Button
            type="button"
            variant="subtle"
            size="sm"
            onClick={() => {
              note(who, { seen: key });
              setAside(null);
              hint();
            }}
          >
            Not now
          </Button>
        </div>
      </section>
    );
  }

  if (noteKind) {
    return (
      <p
        ref={cornerRef}
        role="status"
        className="animate-rise fixed z-40 max-w-[230px] rounded-md bg-foreground px-3 py-2 text-[13px] font-medium text-background shadow-pop"
      >
        {noteKind === "hint"
          ? "You can start a page's tour from here any time."
          : "There's nothing to show on this page right now."}
      </p>
    );
  }
  return null;
}
