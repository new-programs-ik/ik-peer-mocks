import assert from "node:assert/strict";

// The pure parts of the motion effects (lib/motion.ts). The moving parts are
// looked at in a browser; these are the sums they rely on.
const m = await import(new URL("../../lib/motion.ts", import.meta.url).href);

// ---- Rolling numbers / flip board: which characters are digits ---------------
assert.deepEqual(m.digitSlots("12"), [
  { digit: true, ch: "1" },
  { digit: true, ch: "2" },
]);
// A decimal point or a colon is shown as it is, between the strips.
assert.deepEqual(m.digitSlots("4.6").map((s: { digit: boolean; ch: string }) => (s.digit ? "#" : s.ch)).join(""), "#.#");
assert.deepEqual(m.digitSlots("22:14").map((s: { digit: boolean; ch: string }) => (s.digit ? "#" : s.ch)).join(""), "##:##");
assert.deepEqual(m.digitSlots(""), []);
// Words have no digits: the countdown's "Live" and "Done" stay plain text.
assert.equal(m.hasDigits("Live"), false);
assert.equal(m.hasDigits("Done"), false);
assert.equal(m.hasDigits("40"), true);
assert.equal(m.hasDigits("1:05"), true);
// How far a strip of 0-9 is slid up to show a digit (each digit is a tenth).
assert.equal(m.stripShift("0"), 0);
assert.equal(m.stripShift("7"), -70);
assert.equal(m.stripShift("9"), -90);

// ---- Theme reveal: the circle must reach the farthest corner ------------------
// Button in the top-right corner of a 1000 x 600 window.
assert.equal(Math.round(m.revealRadius(960, 30, 1000, 600)), Math.round(Math.hypot(960, 570)));
// Dead centre: half the diagonal.
assert.equal(Math.round(m.revealRadius(500, 300, 1000, 600)), Math.round(Math.hypot(500, 300)));
// Bottom-left corner.
assert.equal(Math.round(m.revealRadius(0, 600, 1000, 600)), Math.round(Math.hypot(1000, 600)));

// ---- Row grows into the page: from one box to another ------------------------
const row = { left: 40, top: 300, width: 600, height: 80 };
const hero = { left: 40, top: 120, width: 600, height: 200 };
// The page's header starts where the row was (moved down 180 px, squashed to
// 80/200 of its height) and ends as itself.
assert.equal(m.growTransform(row, hero), "translate(0px, 180px) scale(1, 0.4)");
assert.equal(m.growTransform(hero, hero), "translate(0px, 0px) scale(1, 1)");
assert.equal(m.growTransform({ left: 10, top: 0, width: 300, height: 100 }, hero), "translate(-30px, -120px) scale(0.5, 0.5)");
// A box with no size can't be grown from (it would divide by zero).
assert.equal(m.growTransform(row, { left: 0, top: 0, width: 0, height: 0 }), null);

// The row's box is remembered only briefly, for one destination, and used once.
const store = new Map<string, string>();
const storage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
};
m.rememberBox(storage, "mock-page", row, 1000);
// Another page does not pick it up (and leaves it for the right one)...
assert.equal(m.takeBox(storage, "mocks-list", 1500), null);
// ...the right one does, once.
assert.deepEqual(m.takeBox(storage, "mock-page", 1500), row);
assert.equal(m.takeBox(storage, "mock-page", 1600), null);
// Too old (the page took a long time): no animation, and the note is cleared.
m.rememberBox(storage, "mock-page", row, 3000);
assert.equal(m.takeBox(storage, "mock-page", 3000 + m.BOX_MAX_AGE_MS + 1), null);
assert.equal(store.size, 0);
// Unreadable or missing notes are ignored.
store.set(m.BOX_KEY, "not json");
assert.equal(m.takeBox(storage, "mock-page", 0), null);
assert.equal(m.takeBox(null, "mock-page", 0), null);

// ---- Lists that glide: how far a card has to travel ---------------------------
assert.equal(m.glideOffset(120, 320), -200); // it was higher up: start 200 px above
assert.equal(m.glideOffset(320, 120), 200);
assert.equal(m.glideOffset(120, 120.4), 0); // less than a pixel is not a move
assert.equal(m.glideOffset(undefined, 120), null); // new on the page: fades in instead

console.log("motion checks passed");
