// Browse: where the viewer already stands on an open request. Pure rules (no
// I/O). The rows are the viewer's own invitations and mocks, read under their
// session (the database only returns the ones they are part of).

export type Standing =
  // I raised a hand and it is still waiting for the owner. Can be withdrawn.
  | { kind: "raised"; invitationId: string; proposedStart: string | null }
  // The owner invited me. Answered in My Mocks.
  | { kind: "invited" }
  // A mock is booked between us on this request.
  | { kind: "booked" }
  // A mock was booked, and the owner has since changed the times: it needs a
  // new time (My Mocks).
  | { kind: "reconfirm" }
  // A mock was booked here before and is no longer on (cancelled or finished).
  // The database does not allow a second raised hand on the same request.
  | { kind: "over" };

export type MyInvitationRow = {
  id: string;
  request_id: string;
  status: string;
  origin: string | null;
  inviter_learner_id: string;
  invitee_learner_id: string;
  proposed_start: string | null;
};

// A mock of the viewer's on one of the listed requests that is still on.
export type MyActiveMock = { request_id: string; status: string };

const RANK: Record<Standing["kind"], number> = { over: 1, raised: 2, invited: 3, reconfirm: 4, booked: 5 };

// `mock` = the status of my mock on this request that is still on (undefined
// if none), or null when my mocks could not be read.
function standingOf(row: MyInvitationRow, myId: string, mock: string | undefined | null): Standing | null {
  if (row.status === "accepted") {
    // Accepted only says a mock was booked once. Whether it still is depends
    // on the mock itself.
    if (mock === null) return null;
    if (mock === "scheduled") return { kind: "booked" };
    if (mock === "needs_reconfirmation") return { kind: "reconfirm" };
    return { kind: "over" };
  }
  if (row.status !== "pending") return null;
  if (row.origin === "volunteer_handraise" && row.inviter_learner_id === myId) {
    return { kind: "raised", invitationId: row.id, proposedStart: row.proposed_start };
  }
  if (row.invitee_learner_id === myId) return { kind: "invited" };
  return null;
}

// One standing per request. With several rows on one request the strongest
// wins: booked, needs a new time, invited, raised, and last a booking that is
// over. `activeMocks` = my mocks on these requests that are scheduled or
// waiting for a new time; null when they could not be read (an accepted
// invitation then says nothing, rather than guessing "booked").
export function standingByRequest(
  rows: MyInvitationRow[],
  myId: string,
  activeMocks: MyActiveMock[] | null,
): Record<string, Standing> {
  const mockOn: Record<string, string> = {};
  for (const m of activeMocks ?? []) {
    if (m.status === "scheduled" || !mockOn[m.request_id]) mockOn[m.request_id] = m.status;
  }
  const out: Record<string, Standing> = {};
  for (const row of rows) {
    const s = standingOf(row, myId, activeMocks === null ? null : mockOn[row.request_id]);
    if (!s) continue;
    const have = out[row.request_id];
    if (!have || RANK[s.kind] > RANK[have.kind]) out[row.request_id] = s;
  }
  return out;
}

const DAY_MS = 24 * 60 * 60 * 1000;

// Would withdrawing a raised hand now count against reliability? Yes when the
// start that was proposed is still ahead and no more than 24 hours away. Same
// rule as rescind_invitation in the database (migration 0035).
export function withdrawIsLate(proposedStart: string | null | undefined, nowMs: number): boolean {
  if (!proposedStart) return false;
  const t = new Date(proposedStart).getTime();
  return Number.isFinite(t) && t > nowMs && t <= nowMs + DAY_MS;
}
