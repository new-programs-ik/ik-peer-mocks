import type { createClient } from "@/utils/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

// A new time proposed for a booked mock. Whoever did not propose it has to
// answer (confirm or reject); until then the mock stays at its current time.

export type ProposalRow = {
  id: string;
  reschedule_proposed_start: string | null;
  reschedule_proposed_by_learner_id: string | null;
};
export type Proposal = { proposedStart: string | null; byMe: boolean };

// Pending proposals keyed by mock id. A row with no proposer on record is left
// out: it can't be said who has to answer it.
export function proposalsByMock(rows: ProposalRow[], myId: string): Record<string, Proposal> {
  const out: Record<string, Proposal> = {};
  for (const r of rows) {
    if (!r.reschedule_proposed_by_learner_id) continue;
    out[r.id] = {
      proposedStart: r.reschedule_proposed_start,
      byMe: r.reschedule_proposed_by_learner_id === myId,
    };
  }
  return out;
}

// How many are waiting for me (proposed by my partner).
export function countToAnswer(byMock: Record<string, Proposal>): number {
  return Object.values(byMock).filter((p) => !p.byMe).length;
}

// The viewer's booked mocks that have a new time waiting for an answer. Reads
// the viewer's own mocks only: the database returns just the ones they are part
// of. On a failed read it answers "none" and logs, so a badge is missed rather
// than a page broken.
export async function readMockProposals(supabase: ServerClient, myId: string): Promise<Record<string, Proposal>> {
  const { data, error } = await supabase
    .from("session")
    .select("id, reschedule_proposed_start, reschedule_proposed_by_learner_id")
    .eq("status", "scheduled")
    .eq("reschedule_status", "proposed");
  if (error) {
    console.error("[mocks] reading proposed new times failed:", error.message);
    return {};
  }
  return proposalsByMock((data as ProposalRow[] | null) ?? [], myId);
}
