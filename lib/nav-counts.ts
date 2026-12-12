import type { createClient } from "@/utils/supabase/server";
import { countToAnswer, readMockProposals } from "./mock-proposals";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export type NavCounts = {
  // Things waiting for the person on "My Mocks": pending invitations + raised
  // hands on their requests + mocks to reconfirm + new times a partner proposed
  // + scorecards owed.
  mocks: number;
};

// Read-only badge counts for the nav. Reuses the existing SECURITY DEFINER read
// functions (each scoped to the caller). Returns zeros when signed out / no row.
// `myId` (the caller's learner id) is needed to tell a new time their partner
// proposed from one they proposed themselves; without it those are not counted.
export async function getNavCounts(supabase: ServerClient, myId?: string | null): Promise<NavCounts> {
  try {
    const [invites, handraises, reconfirms, completed, proposals] = await Promise.all([
      supabase.rpc("get_my_pending_invitations"),
      supabase.rpc("get_my_incoming_handraises"),
      supabase.rpc("get_my_reconfirm_sessions"),
      supabase.rpc("get_my_completed_sessions"),
      myId ? readMockProposals(supabase, myId) : Promise.resolve({}),
    ]);

    const len = (d: unknown) => (Array.isArray(d) ? d.length : 0);
    const feedbackOwed = Array.isArray(completed.data)
      ? (completed.data as Array<{ status: string; i_left_feedback: boolean }>).filter(
          (s) => s.status === "completed" && !s.i_left_feedback,
        ).length
      : 0;

    return {
      mocks:
        len(invites.data) + len(handraises.data) + len(reconfirms.data) + countToAnswer(proposals) + feedbackOwed,
    };
  } catch {
    return { mocks: 0 };
  }
}
