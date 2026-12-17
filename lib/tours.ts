// The page tours ("Show me around"): their words, which page has which tour,
// what to do when the thing a step points at is not on the page, where the card
// goes, and what a person has already seen. Pure (no imports), so all of it can
// be checked: scripts/checks/tours.check.mts. The tour itself is drawn by
// components/tour/tour-host.tsx. Design: docs/superpowers/specs/
// 2026-12-17-walkthroughs-design.md.
//
// To add a tour: write it here, add its page to tourFor(), and put the marks it
// points at (data-tour="...") on the page. The check fails on a missing mark.

export type TourPicture = "swap";
export type TourStep = {
  // data-tour marks; the first one found on the page is pointed at.
  target?: string[];
  // A small moving picture: shown when the first mark is not on the page (a new
  // person's page is often empty). No mark found and no picture: left out.
  picture?: TourPicture;
  title: string;
  say: string;
  // The opening card: in the middle of the screen, with a way to decline.
  welcome?: boolean;
  // The thing sits in the menu: it does not scroll, and the card goes beside it.
  fixed?: boolean;
  side?: "right";
};
export type Tour = {
  // The question in the corner card that offers the tour. null: no offer, the
  // tour opens by itself the first time (Home only).
  ask: string | null;
  // With no offer: the mark that has to be on the page for the tour to open by
  // itself. Home's is the "Your first mock" list, which is gone after the first
  // mock, so nobody past it is welcomed like a newcomer on a second device.
  opensWith?: string;
  steps: TourStep[];
};
export type TourKey = "home" | "post";

export const TOURS: Record<TourKey, Tour> = {
  home: {
    ask: null,
    opensWith: "first-mock",
    steps: [
      {
        welcome: true,
        picture: "swap",
        title: "Welcome{name}. Here's the idea",
        say: "You and another IK learner interview each other for 90 minutes, about 45 each. Then you swap scorecards.",
      },
      {
        target: ["hero-start"],
        title: "Two ways to get a mock",
        say: "Post a request and people come to you. Or browse what others posted and raise a hand.",
      },
      {
        target: ["hero-next"],
        title: "The next thing to do",
        say: "This block always shows what's next for you, with the button to do it.",
      },
      {
        target: ["first-mock"],
        title: "Your first mock, step by step",
        say: "This list ticks itself as you go, and leaves after your first mock.",
      },
      {
        target: ["nav-mocks"],
        fixed: true,
        side: "right",
        title: "Replies land in My Mocks",
        say: "Invitations, booked mocks and scorecards are all here. A blue number means someone is waiting for you.",
      },
    ],
  },
  post: {
    ask: "New to posting a request?",
    steps: [
      {
        target: ["post-topic"],
        title: "Say what you want to practice",
        say: 'One line is enough, such as "Design a news feed" or "Graph problems".',
      },
      {
        target: ["post-types"],
        title: "Pick the kind of interview",
        say: "The choices follow your role. Pick at least one.",
      },
      {
        target: ["post-times"],
        title: "Add times when you're free",
        say: "Tap a day, then a part of the day. Your partner picks a 90-minute start inside one of them.",
      },
      {
        target: ["post-submit"],
        title: "Post it",
        say: "It stays open for at least 7 days. Next you'll see who fits, and you can invite them.",
      },
    ],
  },
};

// Which tour a page has (null: none, and "Show me around" is not offered).
export function tourFor(pathname: string): TourKey | null {
  if (pathname === "/home") return "home";
  if (pathname === "/request/new") return "post";
  return null;
}

// "Welcome{name}" -> "Welcome, Sam", or just "Welcome" without a name.
export function withName(text: string, firstName: string | null): string {
  return text.replace("{name}", firstName ? `, ${firstName}` : "");
}

// ---- Steps and the marks on the page --------------------------------------------

type Has = (mark: string) => boolean;

// What a step points at on this page, and whether it shows its picture.
export function pointAt(step: TourStep, has: Has): { name: string | null; picture: TourPicture | null } {
  const marks = step.target ?? [];
  const found = marks.findIndex(has);
  const picture = step.picture ?? null;
  if (found === -1) return { name: null, picture };
  return { name: marks[found], picture: found > 0 ? picture : null };
}

export function usableSteps(steps: TourStep[], has: Has): TourStep[] {
  return steps.filter((s) => {
    const at = pointAt(s, has);
    return s.welcome || at.name !== null || at.picture !== null;
  });
}

// The page has finished loading once something the tour points at is there.
// Marks in the menu do not count: the menu is there from the start.
export function isLoaded(steps: TourStep[], has: Has): boolean {
  return steps.some((s) => !s.fixed && (s.target ?? []).some(has));
}

// What to do the first time someone is on this page: open the tour, or offer it
// in the corner card. null: the page is still loading, or neither.
export function firstVisit(tour: Tour, has: Has): "open" | "offer" | null {
  if (!isLoaded(tour.steps, has)) return null;
  if (tour.ask !== null) return "offer";
  return tour.opensWith && has(tour.opensWith) ? "open" : null;
}

// ---- Where things go ---------------------------------------------------------------

export type Rect = { left: number; top: number; width: number; height: number };
export type Size = { width: number; height: number };

const PAD = 6; // space between the thing and the edge of its highlight
const GAP = 12; // space between the highlight and the card
const EDGE = 8; // the card keeps this far from the edge of the screen

// The highlight around a thing, kept on the screen.
export function holeFor(target: Rect, view: Size): Rect {
  const left = Math.min(Math.max(2, target.left - PAD), view.width - 4);
  const top = Math.min(Math.max(2, target.top - PAD), view.height - 4);
  const right = Math.max(left + 2, Math.min(view.width - 2, target.left + target.width + PAD));
  const bottom = Math.max(top + 2, Math.min(view.height - 2, target.top + target.height + PAD));
  return { left, top, width: right - left, height: bottom - top };
}

// The card's place: under the thing if it fits, else above, else beside it; a
// menu item gets it beside. Always fully on screen. When it fits nowhere it
// covers the end with more room: across the middle on a narrow screen, else at
// the right, because the words and buttons of a thing start at its left.
export function placeCard(o: {
  hole: Rect | null;
  card: Size;
  view: Size;
  narrow: boolean;
  side?: "right";
}): { x: number; y: number } {
  const { hole, card, view, narrow } = o;
  const maxX = Math.max(EDGE, view.width - card.width - EDGE);
  const maxY = Math.max(EDGE, view.height - card.height - EDGE);
  const keep = (x: number, y: number) => ({
    x: Math.round(Math.min(Math.max(EDGE, x), maxX)),
    y: Math.round(Math.min(Math.max(EDGE, y), maxY)),
  });
  const midX = (view.width - card.width) / 2;
  if (!hole) return keep(midX, (view.height - card.height) / 2);

  const right = hole.left + hole.width;
  const bottom = hole.top + hole.height;
  if (o.side === "right" && !narrow && right + GAP + card.width <= view.width - EDGE) {
    return keep(right + GAP, hole.top - 8);
  }
  const x = narrow ? midX : hole.left;
  if (bottom + GAP + card.height <= view.height - EDGE) return keep(x, bottom + GAP);
  if (hole.top - GAP - card.height >= EDGE) return keep(x, hole.top - GAP - card.height);
  if (!narrow) {
    if (right + GAP + card.width <= view.width - EDGE) return keep(right + GAP, hole.top);
    if (hole.left - GAP - card.width >= EDGE) return keep(hole.left - GAP - card.width, hole.top);
  }
  return keep(narrow ? midX : right - card.width, hole.top > view.height - bottom ? EDGE : maxY);
}

// How far to scroll the page (positive: down) so the thing and the card under it
// both fit. 0 when they already do, so the page does not move without need.
// `topBar`: the height of a bar that stays at the top of the screen (phones).
export function scrollNeeded(o: { target: Rect; card: Size; view: Size; topBar: number }): number {
  const { target, card, view, topBar } = o;
  const highest = topBar + PAD + EDGE;
  const lowest = Math.max(highest, view.height - target.height - PAD - GAP - card.height - EDGE);
  const goal = Math.min(Math.max(target.top, highest), lowest);
  return Math.round(target.top - goal);
}

// ---- What has been seen --------------------------------------------------------------
// Kept in this browser's own storage, per person (`who`, a piece of their
// learner id), so a second person on the same device starts fresh:
//   { "<who>": { "seen": ["home"], "hinted": true } }

export const TOUR_STORE_KEY = "ikpm-tours";
export type TourMemory = { seen: string[]; hinted: boolean };

function parseAll(raw: string | null): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(raw ?? "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

// Anything unreadable counts as "nothing seen yet".
export function readMemory(raw: string | null, who: string): TourMemory {
  const mine = parseAll(raw)[who] as { seen?: unknown; hinted?: unknown } | undefined | null;
  const seen = Array.isArray(mine?.seen) ? mine.seen.filter((k): k is string => typeof k === "string") : [];
  return { seen, hinted: mine?.hinted === true };
}

// The text to store after something new was seen.
export function remember(raw: string | null, who: string, add: { seen?: string; hinted?: boolean }): string {
  const all = parseAll(raw);
  const old = readMemory(raw, who);
  const seen = add.seen && !old.seen.includes(add.seen) ? [...old.seen, add.seen] : old.seen;
  return JSON.stringify({ ...all, [who]: { seen, hinted: old.hinted || add.hinted === true } });
}
