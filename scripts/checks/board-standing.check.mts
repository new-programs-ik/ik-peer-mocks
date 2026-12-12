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

// My mocks on these requests that are still on (booked, or waiting for a new
// time). An accepted invitation alone does not say a mock is still booked: the
// mock may have been cancelled or finished since.
const SCHEDULED = [{ request_id: "req-1", status: "scheduled" }];

// I raised a hand and it is still waiting: I can withdraw it.
assert.deepEqual(b.standingByRequest([row({})], ME, []), {
  "req-1": { kind: "raised", invitationId: "inv-1", proposedStart: "2026-12-16T12:00:00+00:00" },
});

// The owner invited me: that is answered in My Mocks, not withdrawn here.
assert.deepEqual(
  b.standingByRequest([row({ origin: "requester_invite", inviter_learner_id: OWNER, invitee_learner_id: ME })], ME, []),
  { "req-1": { kind: "invited" } },
);

// Accepted either way round, and the mock is still on: booked.
assert.deepEqual(b.standingByRequest([row({ status: "accepted" })], ME, SCHEDULED), { "req-1": { kind: "booked" } });
assert.deepEqual(
  b.standingByRequest(
    [row({ status: "accepted", origin: "requester_invite", inviter_learner_id: OWNER, invitee_learner_id: ME })],
    ME,
    SCHEDULED,
  ),
  { "req-1": { kind: "booked" } },
);
// Accepted, and the owner has since changed the times: it needs a new time.
assert.deepEqual(
  b.standingByRequest([row({ status: "accepted" })], ME, [{ request_id: "req-1", status: "needs_reconfirmation" }]),
  { "req-1": { kind: "reconfirm" } },
);
// Accepted, but the mock was cancelled or is finished: nothing is booked any
// more. (The database still refuses a second raised hand on this request.)
assert.deepEqual(b.standingByRequest([row({ status: "accepted" })], ME, []), { "req-1": { kind: "over" } });
assert.deepEqual(
  b.standingByRequest([row({ status: "accepted" })], ME, [{ request_id: "another", status: "scheduled" }]),
  { "req-1": { kind: "over" } },
);
// My mocks could not be read: say nothing about an accepted row, rather than guess.
assert.deepEqual(b.standingByRequest([row({ status: "accepted" })], ME, null), {});
assert.deepEqual(b.standingByRequest([row({})], ME, null), {
  "req-1": { kind: "raised", invitationId: "inv-1", proposedStart: "2026-12-16T12:00:00+00:00" },
});

// Finished rows say nothing about where I stand now.
assert.deepEqual(b.standingByRequest([row({ status: "cancelled" }), row({ status: "declined" })], ME, []), {});
assert.deepEqual(b.standingByRequest([], ME, []), {});

// Several rows on one request: booked beats invited beats raised, whatever the order.
const raised = row({ id: "inv-r" });
const invited = row({ id: "inv-i", origin: "requester_invite", inviter_learner_id: OWNER, invitee_learner_id: ME });
const booked = row({ id: "inv-b", status: "accepted" });
assert.deepEqual(b.standingByRequest([raised, invited], ME, []), { "req-1": { kind: "invited" } });
assert.deepEqual(b.standingByRequest([invited, raised], ME, []), { "req-1": { kind: "invited" } });
assert.deepEqual(b.standingByRequest([raised, booked, invited], ME, SCHEDULED), { "req-1": { kind: "booked" } });
// An old booking that is over does not hide a new invitation that needs an answer.
assert.deepEqual(b.standingByRequest([booked, invited], ME, []), { "req-1": { kind: "invited" } });
assert.deepEqual(b.standingByRequest([invited, booked], ME, []), { "req-1": { kind: "invited" } });

// Each request is judged on its own.
assert.deepEqual(
  b.standingByRequest([row({}), row({ id: "inv-2", request_id: "req-2", status: "accepted" })], ME, [
    { request_id: "req-2", status: "scheduled" },
  ]),
  {
    "req-1": { kind: "raised", invitationId: "inv-1", proposedStart: "2026-12-16T12:00:00+00:00" },
    "req-2": { kind: "booked" },
  },
);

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
