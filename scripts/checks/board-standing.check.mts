import assert from "node:assert/strict";

// Browse: where the viewer stands on each open request (lib/board-standing.ts).
const b = await import(new URL("../../lib/board-standing.ts", import.meta.url).href);

const ME = "me";
const OWNER = "owner";
const row = (over: Record<string, unknown>) => ({
  id: "inv-1",
  request_id: "req-1",
  status: "pending",
  origin: "volunteer_handraise",
  inviter_learner_id: ME,
  invitee_learner_id: OWNER,
  proposed_start: "2026-12-16T12:00:00+00:00",
  ...over,
});

// I raised a hand and it is still waiting: I can withdraw it.
assert.deepEqual(b.standingByRequest([row({})], ME), {
  "req-1": { kind: "raised", invitationId: "inv-1", proposedStart: "2026-12-16T12:00:00+00:00" },
});

// The owner invited me: that is answered in My Mocks, not withdrawn here.
assert.deepEqual(
  b.standingByRequest([row({ origin: "requester_invite", inviter_learner_id: OWNER, invitee_learner_id: ME })], ME),
  { "req-1": { kind: "invited" } },
);

// Accepted either way round: a mock is booked.
assert.deepEqual(b.standingByRequest([row({ status: "accepted" })], ME), { "req-1": { kind: "booked" } });
assert.deepEqual(
  b.standingByRequest(
    [row({ status: "accepted", origin: "requester_invite", inviter_learner_id: OWNER, invitee_learner_id: ME })],
    ME,
  ),
  { "req-1": { kind: "booked" } },
);

// Finished rows say nothing about where I stand now.
assert.deepEqual(b.standingByRequest([row({ status: "cancelled" }), row({ status: "declined" })], ME), {});
assert.deepEqual(b.standingByRequest([], ME), {});

// Several rows on one request: booked beats invited beats raised, whatever the order.
const raised = row({ id: "inv-r" });
const invited = row({ id: "inv-i", origin: "requester_invite", inviter_learner_id: OWNER, invitee_learner_id: ME });
const booked = row({ id: "inv-b", status: "accepted" });
assert.deepEqual(b.standingByRequest([raised, invited], ME), { "req-1": { kind: "invited" } });
assert.deepEqual(b.standingByRequest([invited, raised], ME), { "req-1": { kind: "invited" } });
assert.deepEqual(b.standingByRequest([raised, booked, invited], ME), { "req-1": { kind: "booked" } });

// Each request is judged on its own.
assert.deepEqual(b.standingByRequest([row({}), row({ id: "inv-2", request_id: "req-2", status: "accepted" })], ME), {
  "req-1": { kind: "raised", invitationId: "inv-1", proposedStart: "2026-12-16T12:00:00+00:00" },
  "req-2": { kind: "booked" },
});

// ---- Is withdrawing "late"? Same rule as rescind_invitation (0035) ------------
const now = Date.parse("2026-12-15T12:00:00Z");
// The start I proposed is less than 24 hours away: late.
assert.equal(b.withdrawIsLate("2026-12-16T11:59:00Z", now), true);
assert.equal(b.withdrawIsLate("2026-12-16T12:00:00+00:00", now), true); // exactly 24 hours counts
// More than 24 hours away: not late.
assert.equal(b.withdrawIsLate("2026-12-16T12:01:00Z", now), false);
// Already passed: nothing left to disrupt, so not late.
assert.equal(b.withdrawIsLate("2026-12-15T11:00:00Z", now), false);
// Nothing on record: not late.
assert.equal(b.withdrawIsLate(null, now), false);
assert.equal(b.withdrawIsLate("not a date", now), false);

console.log("board-standing checks passed");
