// Browse: where the viewer already stands on an open request. Pure rules (no
// I/O). The rows are the viewer's own invitations, read under their session
// (the database only returns invitations they are part of).

export type Standing =
  // I raised a hand and it is still waiting for the owner. Can be withdrawn.
  | { kind: "raised"; invitationId: string; proposedStart: string | null }
  // The owner invited me. Answered in My Mocks.
  | { kind: "invited" }
  // A mock is booked between us on this request.
  | { kind: "booked" };

export type MyInvitationRow = {
  id: string;
  request_id: string;
  status: string;
  origin: string | null;
  inviter_learner_id: string;
  invitee_learner_id: string;
  proposed_start: string | null;
};

const RANK: Record<Standing["kind"], number> = { raised: 1, invited: 2, booked: 3 };

function standingOf(row: MyInvitationRow, myId: string): Standing | null {
  if (row.status === "accepted") return { kind: "booked" };
  if (row.status !== "pending") return null;
  if (row.origin === "volunteer_handraise" && row.inviter_learner_id === myId) {
    return { kind: "raised", invitationId: row.id, proposedStart: row.proposed_start };
  }
  if (row.invitee_learner_id === myId) return { kind: "invited" };
  return null;
}

// One standing per request. With several rows on one request the strongest
// wins: booked, then invited, then raised.
export function standingByRequest(rows: MyInvitationRow[], myId: string): Record<string, Standing> {
  const out: Record<string, Standing> = {};
  for (const row of rows) {
    const s = standingOf(row, myId);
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
