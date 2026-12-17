import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// The page tours ("Show me around"): their words, the marks they point at, and
// the sums that place the card.
const t = await import(new URL("../../lib/tours.ts", import.meta.url).href);
type Step = { target?: string[]; picture?: string; title: string; say: string; welcome?: boolean; fixed?: boolean; side?: string };
type Tour = { ask: string | null; opensWith?: string; needs?: string[]; steps: Step[] };
const TOURS = t.TOURS as Record<string, Tour>;

// ---- The words ----------------------------------------------------------------
const words = (s: string) => s.trim().split(/\s+/).length;
for (const [key, tour] of Object.entries(TOURS)) {
  assert.ok(tour.steps.length >= 2 && tour.steps.length <= 5, `${key}: 2 to 5 steps`);
  // Home opens by itself; every other page asks first.
  assert.equal(tour.ask === null, key === "home", `${key}: only Home starts by itself`);
  for (const s of tour.steps) {
    assert.ok(words(s.title) <= 8, `${key}: title too long: ${s.title}`);
    assert.ok(words(s.say) <= 30, `${key}: more than 30 words: ${s.say}`);
    assert.ok(/[.?!]$/.test(s.say), `${key}: ends without a full stop: ${s.say}`);
    assert.ok(s.welcome || s.target?.length || s.picture, `${key}: "${s.title}" points at nothing and shows nothing`);
  }
}
assert.equal(t.withName("Welcome{name}. Here's the idea", "Sam"), "Welcome, Sam. Here's the idea");
assert.equal(t.withName("Welcome{name}. Here's the idea", null), "Welcome. Here's the idea");

// ---- Every mark a tour points at is really in the app ---------------------------
// If a page changes and loses its mark, its tour would quietly skip a step.
const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const marks = new Set<string>();
// The ways a mark is written: tour="x", data-tour={`nav-${...}`},
// data-tour={ok ? "x" : undefined}, and { key: "past", tour: "x" } in a list.
const MARK = [
  /(?:data-tour|tour)=(?:"([\w-]+)"|\{`([^`]+)`\})/g,
  /(?:data-tour|tour)=\{[^{}]*?"([\w-]+)"[^{}]*\}/g,
  /\btour:\s*"([\w-]+)"/g,
];
function scan(dir: string) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) scan(p);
    else if (p.endsWith(".tsx")) {
      const src = readFileSync(p, "utf8");
      for (const re of MARK) for (const m of src.matchAll(re)) marks.add(m[1] ?? m[2]);
    }
  }
}
scan(join(ROOT, "app"));
scan(join(ROOT, "components"));
const known = (name: string) =>
  marks.has(name) || [...marks].some((m) => m.includes("${") && name.startsWith(m.slice(0, m.indexOf("${"))));
for (const [key, tour] of Object.entries(TOURS)) {
  for (const s of tour.steps) for (const name of s.target ?? []) assert.ok(known(name), `${key}: no page has data-tour="${name}"`);
  // A tour that applies only while a certain thing is on the page names one of
  // its own steps' marks, so the line above covers it too.
  for (const n of tour.needs ?? []) assert.ok(tour.steps.some((s) => s.target?.includes(n)), `${key}: needs "${n}", which none of its steps points at`);
}

// Every picture a step shows exists, with a sentence for screen readers.
const pictures = readFileSync(join(ROOT, "components/tour/tour-picture.tsx"), "utf8");
for (const tour of Object.values(TOURS)) {
  for (const s of tour.steps) if (s.picture) assert.match(pictures, new RegExp(`\\b${s.picture}: "`), `no picture called "${s.picture}"`);
}

// Help shows a moving picture beside each of its five steps, and each one exists.
const help = readFileSync(join(ROOT, "app/help/page.tsx"), "utf8");
const helpPictures = [...help.matchAll(/\bpicture: "(\w+)"/g)].map((m) => m[1]);
assert.equal(helpPictures.length, 5, "each of Help's five steps names a picture");
for (const p of helpPictures) assert.match(pictures, new RegExp(`\\b${p}: "`), `Help names a picture that does not exist: "${p}"`);

// The profile form has a tour but no menu, so its top bar carries the button.
assert.match(readFileSync(join(ROOT, "components/nav/setup-bar.tsx"), "utf8"), /<ShowMeAround\b/, "the top bar of the profile form needs Show me around");
// So does the admin area's header.
assert.match(readFileSync(join(ROOT, "app/admin/layout.tsx"), "utf8"), /<ShowMeAround\b/, "the admin header needs Show me around");

// ---- Leaving a page ends its tour ------------------------------------------------
// The host sits in the app frame, which stays while pages change, so without a
// key per page a half-finished tour would wait and pop up again on the way back.
const frame = readFileSync(join(ROOT, "components/nav/app-shell.tsx"), "utf8");
assert.match(frame, /<TourHost\s[^>]*key=\{pathname\}/, "the tour host must start over on every page");

// ---- Which page has which tour --------------------------------------------------
const pages: [string, string[]][] = [
  ["/home", ["home"]], ["/request/new", ["post"]], ["/requests", ["requests"]], ["/browse", ["browse"]],
  ["/mocks", ["mocks"]], ["/settings", ["settings"]], ["/onboarding", ["profile"]],
  // A mock's page: the scorecard tour once it is over, else the booked one.
  ["/sessions/0b2f-11aa", ["after", "mock"]],
  // No tour: Help, the rules, joining a cohort, editing a request, staff screens.
  ["/help", []], ["/consent", []], ["/code-of-conduct", []], ["/join/AB12CD34", []], ["/request/0b2f/edit", []],
  ["/", []], ["/sessions", []], ["/invitations", []],
  // The admin area (its own frame; the button sits in its header).
  ["/admin", ["admin"]], ["/admin/learners", ["admin-learners"]], ["/admin/learners/0b2f-11aa", ["admin-learner"]],
  ["/admin/cohorts", ["admin-cohorts"]], ["/admin/cohorts/0b2f-11aa", ["admin-cohort"]], ["/admin/disputes", ["admin-disputes"]],
  ["/admin/moderation", ["admin-moderation"]], ["/admin/feedback", ["admin-feedback"]], ["/admin/admins", ["admin-admins"]],
  ["/admin/nowhere", []],
];
for (const [path, keys] of pages) assert.deepEqual(t.toursFor(path), keys, path);
for (const [, keys] of pages) for (const k of keys) assert.ok(TOURS[k], `no tour called "${k}"`);

// ---- Steps whose mark is missing ------------------------------------------------
const demo: Step[] = [
  { welcome: true, picture: "swap", title: "a", say: "a." },
  { target: ["hero-start"], title: "b", say: "b." },
  { target: ["hero-next"], title: "c", say: "c." },
  { target: ["invite", "tab"], picture: "accept", title: "d", say: "d." },
];
const on = (...names: string[]) => (n: string) => names.includes(n);
const titles = (has: (n: string) => boolean) => t.usableSteps(demo, has).map((s: Step) => s.title).join("");
assert.equal(titles(on("hero-start", "tab")), "abd"); // the other state's step is left out
assert.equal(titles(on("hero-next")), "acd"); // no mark but a picture: still shown
assert.deepEqual(t.pointAt(demo[3], on("invite", "tab")), { name: "invite", picture: null });
assert.deepEqual(t.pointAt(demo[3], on("tab")), { name: "tab", picture: "accept" }); // second choice: show the picture too
assert.deepEqual(t.pointAt(demo[3], on()), { name: null, picture: "accept" });
assert.deepEqual(t.pointAt(demo[0], on()), { name: null, picture: "swap" });
// The page counts as loaded once something the tour points at is there (the
// opening card alone says nothing about that).
assert.equal(t.isLoaded(demo, on()), false);
assert.equal(t.isLoaded(demo, on("hero-next")), true);

// ---- Which of a page's tours is about what is on it ---------------------------------
const mockPage = ["after", "mock"];
assert.equal(t.pickTour(mockPage, on("mock-join", "mock-partner", "mock-plans")), "mock"); // booked, still ahead
assert.equal(t.pickTour(mockPage, on("mock-partner", "mock-score", "mock-private")), "after"); // over
assert.equal(t.pickTour(mockPage, on("mock-partner", "mock-private")), "after"); // scorecard sent, one question left
assert.equal(t.pickTour(mockPage, on("mock-partner")), null); // cancelled: neither tour is about it
assert.equal(t.pickTour(["mocks"], on()), null); // still loading
assert.equal(t.pickTour(["home"], on("hero-next")), "home");
// No offer on a cancelled mock's page, even though the partner card is there.
assert.equal(t.firstVisit(TOURS.mock, on("mock-partner")), null);
assert.equal(t.firstVisit(TOURS.mock, on("mock-join", "mock-partner")), "offer");

// ---- A first visit: open the tour, offer it, or neither ----------------------------
const home = TOURS.home;
const post = TOURS.post;
assert.equal(t.firstVisit(home, on("nav-mocks")), null); // still loading: only the menu is there
assert.equal(t.firstVisit(post, on()), null);
assert.equal(t.firstVisit(home, on("hero-start", "first-mock", "nav-mocks")), "open");
assert.equal(t.firstVisit(post, on("post-topic")), "offer");
// Past the first mock (or the list was put away) there is no list on Home, and
// the welcome is not for this person: a second device must not greet them again.
assert.equal(t.firstVisit(home, on("hero-next", "nav-mocks")), null);
// Only a tour that opens by itself needs such a mark, and it is one of its own.
for (const [key, tour] of Object.entries(TOURS)) {
  assert.equal(tour.opensWith !== undefined, tour.ask === null, key);
  if (tour.opensWith) assert.ok(tour.steps.some((s) => s.target?.includes(tour.opensWith!)), key);
}

// ---- Where the card goes ---------------------------------------------------------
type Rect = { left: number; top: number; width: number; height: number };
const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
const screens = [
  { width: 1536, height: 730, narrow: false }, { width: 1280, height: 720, narrow: false }, { width: 1024, height: 640, narrow: false },
  { width: 390, height: 760, narrow: true }, { width: 375, height: 667, narrow: true }, { width: 360, height: 640, narrow: true },
];
let seed = 7;
const rnd = (a: number, b: number) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); };
let tried = 0;
for (const view of screens) {
  for (let i = 0; i < 400; i++) {
    const card = { width: view.narrow ? view.width - 24 : 340, height: rnd(150, 230) };
    const w = rnd(40, view.width - 20);
    const h = rnd(30, view.height * 0.8);
    const target = { left: rnd(0, view.width - w), top: rnd(-40, view.height - 60), width: w, height: h };
    const hole: Rect = t.holeFor(target, view);
    assert.ok(hole.left >= 0 && hole.top >= 0 && hole.left + hole.width <= view.width && hole.top + hole.height <= view.height);
    const at = t.placeCard({ hole, card, view, narrow: view.narrow });
    const box = { left: at.x, top: at.y, width: card.width, height: card.height };
    assert.ok(box.left >= 0 && box.top >= 0 && box.left + box.width <= view.width && box.top + box.height <= view.height, "the card is always fully on screen");
    // Whenever there is room above or below, the card covers nothing it describes.
    const room = Math.max(hole.top, view.height - hole.top - hole.height);
    if (room >= card.height + 30) { assert.equal(overlap(box, hole), 0, "covers its target though there was room"); tried++; }
  }
}
assert.ok(tried > 500, `too few cases with room: ${tried}`);
// Nothing to point at: the middle of the screen.
assert.deepEqual(t.placeCard({ hole: null, card: { width: 400, height: 300 }, view: { width: 1200, height: 800 }, narrow: false }), { x: 400, y: 250 });
// No room on any side (a phone held sideways): the right end, because the words
// and buttons of the thing start at its left.
const wideHole = { left: 264, top: 8, width: 540, height: 296 };
const squeezed = t.placeCard({ hole: wideHole, card: { width: 340, height: 180 }, view: { width: 844, height: 390 }, narrow: false });
assert.equal(squeezed.x + 340, wideHole.left + wideHole.width);
// A menu item: beside it, not over the other items.
const beside = t.placeCard({ hole: { left: 10, top: 200, width: 216, height: 44 }, card: { width: 340, height: 190 }, view: { width: 1280, height: 720 }, narrow: false, side: "right" });
assert.ok(beside.x >= 226);

// ---- How far to scroll so the thing and its card both fit -------------------------
const v = { width: 1280, height: 720 };
// Already fine where it is: do not move the page.
assert.equal(t.scrollNeeded({ target: { left: 0, top: 100, width: 600, height: 80 }, card: { width: 340, height: 190 }, view: v, topBar: 0 }), 0);
// Below the screen: bring it up, leaving room for the card under it.
const down = t.scrollNeeded({ target: { left: 0, top: 1500, width: 600, height: 80 }, card: { width: 340, height: 190 }, view: v, topBar: 0 });
assert.ok(1500 - down + 80 + 14 + 190 <= v.height && 1500 - down >= 14);
// Above the screen: scroll up.
assert.ok(t.scrollNeeded({ target: { left: 0, top: -300, width: 600, height: 80 }, card: { width: 340, height: 190 }, view: v, topBar: 0 }) < 0);
// On a phone it must clear the bar at the top.
const up = t.scrollNeeded({ target: { left: 0, top: 20, width: 300, height: 80 }, card: { width: 340, height: 190 }, view: { width: 375, height: 667 }, topBar: 56 });
assert.ok(20 - up >= 56);
// Too tall to fit with its card: its top still shows.
const tall = t.scrollNeeded({ target: { left: 0, top: 900, width: 300, height: 900 }, card: { width: 340, height: 190 }, view: { width: 375, height: 667 }, topBar: 56 });
assert.ok(900 - tall >= 56 && 900 - tall <= 80);

// ---- What has been seen (per person, per device) ----------------------------------
let raw: string | null = null;
assert.equal(t.readMemory(raw, "aa").seen.length, 0);
assert.equal(t.readMemory(raw, "aa").hinted, false);
raw = t.remember(raw, "aa", { seen: "home" });
raw = t.remember(raw, "aa", { seen: "home" }); // twice is once
raw = t.remember(raw, "aa", { seen: "post", hinted: true });
assert.deepEqual(t.readMemory(raw, "aa"), { seen: ["home", "post"], hinted: true });
// Someone else on the same device starts fresh.
assert.deepEqual(t.readMemory(raw, "bb"), { seen: [], hinted: false });
raw = t.remember(raw, "bb", { seen: "home" });
assert.deepEqual(t.readMemory(raw, "aa").seen, ["home", "post"]);
// Unreadable notes are treated as empty, and can be written over.
for (const junk of ["not json", "[]", "null", '{"aa":5}', '{"aa":{"seen":"home"}}']) {
  assert.deepEqual(t.readMemory(junk, "aa"), { seen: [], hinted: false });
  assert.deepEqual(t.readMemory(t.remember(junk, "aa", { seen: "home" }), "aa").seen, ["home"]);
}

console.log("tours checks passed");
