import type { createClient } from "@/utils/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export type NavCounts = {
  // Actionable items surfaced on the "My Mocks" destination: pending invitations
  // + incoming hand-raises + sessions needing reconfirmation + feedback owed.
  mocks: number;
};

// Read-only badge counts for the nav. Reuses the existing SECURITY DEFINER read
// functions (each scoped to the caller). Returns zeros when signed out / no row.
export async function getNavCounts(supabase: ServerClient): Promise<NavCounts> {
  try {
    const [invites, handraises, reconfirms, completed] = await Promise.all([
      supabase.rpc("get_my_pending_invitations"),
      supabase.rpc("get_my_incoming_handraises"),
      supabase.rpc("get_my_reconfirm_sessions"),
      supabase.rpc("get_my_completed_sessions"),
    ]);

    const len = (d: unknown) => (Array.isArray(d) ? d.length : 0);
    const feedbackOwed = Array.isArray(completed.data)
      ? (completed.data as Array<{ status: string; i_left_feedback: boolean }>).filter(
          (s) => s.status === "completed" && !s.i_left_feedback,
        ).length
      : 0;

    return {
      mocks: len(invites.data) + len(handraises.data) + len(reconfirms.data) + feedbackOwed,
    };
  } catch {
    return { mocks: 0 };
  }
}
