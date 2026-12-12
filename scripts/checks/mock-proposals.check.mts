import assert from "node:assert/strict";

// A new time proposed for a booked mock: who has to answer it
// (lib/mock-proposals.ts).
const p = await import(new URL("../../lib/mock-proposals.ts", import.meta.url).href);

const ME = "me";
const PARTNER = "partner";
const rows = [
  { id: "mock-1", reschedule_proposed_start: "2026-12-16T12:00:00+00:00", reschedule_proposed_by_learner_id: PARTNER },
  { id: "mock-2", reschedule_proposed_start: "2026-12-17T09:30:00+00:00", reschedule_proposed_by_learner_id: ME },
];

const byMock = p.proposalsByMock(rows, ME);
// My partner proposed it: I have to answer.
assert.deepEqual(byMock["mock-1"], { proposedStart: "2026-12-16T12:00:00+00:00", byMe: false });
// I proposed it: I am waiting for my partner.
assert.deepEqual(byMock["mock-2"], { proposedStart: "2026-12-17T09:30:00+00:00", byMe: true });
assert.equal(byMock["mock-3"], undefined);

// Only the ones waiting for me count as "needs you".
assert.equal(p.countToAnswer(byMock), 1);
assert.equal(p.countToAnswer(p.proposalsByMock([], ME)), 0);
assert.equal(p.countToAnswer(p.proposalsByMock([rows[1]], ME)), 0);

// A row with nobody on record as the proposer is not counted as mine to answer
// (better to miss a badge than to send someone hunting for nothing).
const odd = p.proposalsByMock(
  [{ id: "mock-9", reschedule_proposed_start: null, reschedule_proposed_by_learner_id: null }],
  ME,
);
assert.deepEqual(odd, {});

console.log("mock-proposals checks passed");
