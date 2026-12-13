import assert from "node:assert/strict";

// "Show next 5" under a request's suggestions: when is there anyone left to show?
const t = await import(new URL("../../lib/suggestion-tiers.ts", import.meta.url).href);

assert.equal(t.TIER_SIZE, 5);
assert.equal(t.MAX_TIERS, 3);

// How many people are left after a batch: those who could be suggested, minus
// the ones just shown. Never below zero.
assert.equal(t.leftAfter(5, 5), 0);
assert.equal(t.leftAfter(12, 5), 7);
assert.equal(t.leftAfter(3, 3), 0);
assert.equal(t.leftAfter(2, 5), 0);

// The bug: exactly five people in all. The first batch is full, yet nobody is
// left, so there must be no "Show next 5" (it used to stay and do nothing).
assert.equal(t.canRevealMore([5], 0), false);
// Exactly ten: after the second full batch nobody is left either.
assert.equal(t.canRevealMore([5, 5], 0), false);

// People are left after a full batch: offer the next one.
assert.equal(t.canRevealMore([5], 2), true);
assert.equal(t.canRevealMore([5, 5], 1), true);
// The last batch was only part-full: that was everyone.
assert.equal(t.canRevealMore([5, 2], 0), false);
assert.equal(t.canRevealMore([3], 0), false);
// Three batches (15 people) is the most a request ever shows, however many are left.
assert.equal(t.canRevealMore([5, 5, 5], 40), false);
// Nothing shown at all: nothing more to show.
assert.equal(t.canRevealMore([], 0), false);
assert.equal(t.canRevealMore([], null), false);

// Lists saved before this fix carry no count of who is left (null). They fall
// back to the old rule, a full last batch may have more, and the first click
// that finds nobody records zero, which then hides the button for good.
assert.equal(t.canRevealMore([5], null), true);
assert.equal(t.canRevealMore([5, 4], null), false);
assert.equal(t.canRevealMore([5, 5, 5], null), false);

// What a saved list says about who is left: a whole number of zero or more,
// anything else counts as "not recorded".
assert.equal(t.readLeft({ tiers: [], left: 0 }), 0);
assert.equal(t.readLeft({ tiers: [], left: 7 }), 7);
assert.equal(t.readLeft({ tiers: [] }), null);
assert.equal(t.readLeft({ tiers: [], left: "3" }), null);
assert.equal(t.readLeft({ tiers: [], left: -1 }), null);
assert.equal(t.readLeft({ tiers: [], left: 2.5 }), null);
assert.equal(t.readLeft(null), null);

// ---- The whole flow, with a pretend list of people ----------------------------
// fillTiers builds the batches still missing. `people` stands in for everyone
// who can be suggested; each call gets the ids already shown and answers with
// the next five and how many could be suggested at that point.
type P = { id: string };
const people = (n: number): P[] => Array.from({ length: n }, (_, i) => ({ id: "p" + i }));
function fetcher(all: P[], calls: number[], failOnCall = 0) {
  return async (exclude: string[]) => {
    calls.push(exclude.length);
    if (failOnCall && calls.length === failOnCall) throw new Error("matching is down");
    const rest = all.filter((p) => !exclude.includes(p.id));
    return { source: "ai", matches: rest.slice(0, t.TIER_SIZE), eligibleCount: rest.length };
  };
}
const sizes = (state: { tiers: { matches: P[] }[] }) => state.tiers.map((x) => x.matches.length);
const none = { tiers: [], left: null };

// Exactly five people. Opening the list shows all five and knows nobody is
// left: no "Show next 5". (Before the fix the button stayed for ever.)
{
  const calls: number[] = [];
  const s1 = await t.fillTiers(none, 1, fetcher(people(5), calls));
  assert.deepEqual(sizes(s1), [5]);
  assert.equal(s1.left, 0);
  assert.equal(s1.changed, true);
  assert.equal(s1.error, null);
  assert.equal(t.canRevealMore(sizes(s1), s1.left), false);
  assert.deepEqual(calls, [0]);
}

// Seven people: five, then "Show next 5" brings the last two and stops.
{
  const calls: number[] = [];
  const f7 = fetcher(people(7), calls);
  const s1 = await t.fillTiers(none, 1, f7);
  assert.equal(s1.left, 2);
  assert.equal(t.canRevealMore(sizes(s1), s1.left), true);
  const s2 = await t.fillTiers(s1, 2, f7);
  assert.deepEqual(sizes(s2), [5, 2]);
  assert.equal(s2.left, 0);
  assert.equal(t.canRevealMore(sizes(s2), s2.left), false);
  // The second call asked for people other than the first five.
  assert.deepEqual(calls, [0, 5]);
  // No repeats across the two batches.
  assert.equal(new Set(s2.tiers.flatMap((x: { matches: P[] }) => x.matches.map((m) => m.id))).size, 7);
}

// Exactly ten: two full batches, then nobody. A further request does not even
// look (nothing is recomputed).
{
  const calls: number[] = [];
  const f10 = fetcher(people(10), calls);
  const s2 = await t.fillTiers(none, 2, f10);
  assert.deepEqual(sizes(s2), [5, 5]);
  assert.equal(s2.left, 0);
  assert.equal(t.canRevealMore(sizes(s2), s2.left), false);
  const s3 = await t.fillTiers(s2, 3, f10);
  assert.deepEqual(sizes(s3), [5, 5]);
  assert.equal(s3.changed, false);
  assert.deepEqual(calls, [0, 5]);
}

// Plenty of people: three batches at most, and no fourth is offered.
{
  const calls: number[] = [];
  const s3 = await t.fillTiers(none, 9, fetcher(people(40), calls));
  assert.deepEqual(sizes(s3), [5, 5, 5]);
  assert.equal(s3.left, 25);
  assert.equal(t.canRevealMore(sizes(s3), s3.left), false);
  assert.equal(calls.length, 3);
}

// A list saved before the fix: five shown, nothing recorded about who is left,
// and in truth nobody is. The button is still there once; the click finds
// nobody, and that is now remembered (changed = it gets saved), so the button
// goes away and stays away.
{
  const calls: number[] = [];
  const five = people(5);
  const saved = { tiers: [{ source: "ai", matches: five }], left: null };
  assert.equal(t.canRevealMore(sizes(saved), saved.left), true);
  const s2 = await t.fillTiers(saved, 2, fetcher(five, calls));
  assert.deepEqual(sizes(s2), [5]);
  assert.equal(s2.left, 0);
  assert.equal(s2.changed, true);
  assert.equal(t.canRevealMore(sizes(s2), s2.left), false);
}

// Nobody to suggest at all: an empty list, nothing to save.
{
  const s1 = await t.fillTiers(none, 1, fetcher([], []));
  assert.deepEqual(sizes(s1), []);
  assert.equal(s1.changed, false);
  assert.equal(s1.error, null);
}

// Matching fails on the second batch: the first one is kept and still shown.
{
  const calls: number[] = [];
  const s2 = await t.fillTiers(none, 2, fetcher(people(12), calls, 2));
  assert.deepEqual(sizes(s2), [5]);
  assert.equal(s2.left, 7);
  assert.equal(s2.changed, true);
  assert.ok(s2.error instanceof Error);
}
// It fails on the very first: nothing to show, and the error is reported.
{
  const s1 = await t.fillTiers(none, 1, fetcher(people(12), [], 1));
  assert.deepEqual(sizes(s1), []);
  assert.equal(s1.changed, false);
  assert.ok(s1.error instanceof Error);
}

// Asking for "0 batches" still means the first one.
{
  const s1 = await t.fillTiers(none, 0, fetcher(people(3), []));
  assert.deepEqual(sizes(s1), [3]);
  assert.equal(s1.left, 0);
}
// The saved list handed in is not altered.
{
  const saved = { tiers: [{ source: "ai", matches: people(5) }], left: 3 };
  await t.fillTiers(saved, 2, fetcher(people(8), []));
  assert.equal(saved.tiers.length, 1);
  assert.equal(saved.left, 3);
}

console.log("suggestion-tiers checks passed");
