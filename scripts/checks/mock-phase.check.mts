import assert from "node:assert/strict";

// Where a booked mock is in time (lib/training-stats.ts). The mock page uses it
// to say "Scheduled", "Live now" or "Ended", and to stop offering "Change of
// plans?" once the time has passed.
const t = await import(new URL("../../lib/training-stats.ts", import.meta.url).href);

const start = Date.parse("2026-12-16T12:00:00Z");
const end = Date.parse("2026-12-16T13:30:00Z");

assert.equal(t.mockPhase(start, end, start - 1), "upcoming");
assert.equal(t.mockPhase(start, end, start), "live");
assert.equal(t.mockPhase(start, end, end - 1), "live");
// From the end time on it has ended, even while the database still says
// "scheduled" (the job that marks mocks completed runs every 15 minutes).
assert.equal(t.mockPhase(start, end, end), "ended");
assert.equal(t.mockPhase(start, end, end + 60 * 60 * 1000), "ended");

// It agrees with the countdown on the same clock.
assert.equal(t.countdownParts(start, end, start).live, true);
assert.equal(t.countdownParts(start, end, end).big, "Done");

console.log("mock-phase checks passed");
