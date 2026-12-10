import { createAdminClient } from "@/lib/supabase/admin";

// Admin-only reads for peer cohorts (service role, behind the admin gate).

type Admin = ReturnType<typeof createAdminClient>;

export type CohortSummary = {
  id: string;
  name: string;
  join_code: string;
  link_active: boolean;
  created_at: string;
  members: number;
  completedMocks: number;
  invitesSent: number;
};

export type CohortMember = {
  id: string;
  full_name: string | null;
  email: string | null;
  joined_at: string | null;
  invited_by: string | null;
  mocks_done: number;
};

type SessionPair = { requester_learner_id: string; partner_learner_id: string };

async function completedSessionsOf(admin: Admin, ids: string[]): Promise<SessionPair[]> {
  if (ids.length === 0) return [];
  const list = ids.join(",");
  const { data } = await admin
    .from("session")
    .select("requester_learner_id, partner_learner_id")
    .eq("status", "completed")
    .or(`requester_learner_id.in.(${list}),partner_learner_id.in.(${list})`);
  return (data as SessionPair[] | null) ?? [];
}

export async function cohortOptions(): Promise<Array<{ id: string; name: string }>> {
  const { data } = await createAdminClient()
    .from("peer_cohort")
    .select("id, name")
    .order("created_at", { ascending: false });
  return (data as Array<{ id: string; name: string }> | null) ?? [];
}

export async function listCohorts(): Promise<CohortSummary[]> {
  const admin = createAdminClient();
  const [{ data: cohorts }, { data: members }, { data: invites }] = await Promise.all([
    admin.from("peer_cohort").select("id, name, join_code, link_active, created_at").order("created_at", { ascending: false }),
    admin.from("learner").select("id, peer_cohort_id").not("peer_cohort_id", "is", null),
    admin.from("peer_cohort_invite").select("peer_cohort_id"),
  ]);
  const memberRows = (members as Array<{ id: string; peer_cohort_id: string }> | null) ?? [];
  const inviteRows = (invites as Array<{ peer_cohort_id: string }> | null) ?? [];
  const cohortOf = new Map(memberRows.map((m) => [m.id, m.peer_cohort_id]));

  const mocks = new Map<string, number>();
  for (const s of await completedSessionsOf(admin, memberRows.map((m) => m.id))) {
    const cs = new Set(
      [cohortOf.get(s.requester_learner_id), cohortOf.get(s.partner_learner_id)].filter(Boolean) as string[],
    );
    for (const c of cs) mocks.set(c, (mocks.get(c) ?? 0) + 1);
  }
  const countIn = (rows: Array<{ peer_cohort_id: string }>, id: string) =>
    rows.filter((r) => r.peer_cohort_id === id).length;

  type Base = Omit<CohortSummary, "members" | "completedMocks" | "invitesSent">;
  return ((cohorts as Base[] | null) ?? []).map((c) => ({
    ...c,
    members: countIn(memberRows, c.id),
    completedMocks: mocks.get(c.id) ?? 0,
    invitesSent: countIn(inviteRows, c.id),
  }));
}

export async function getCohortDetail(
  id: string,
): Promise<{ cohort: CohortSummary; members: CohortMember[] } | null> {
  const cohort = (await listCohorts()).find((c) => c.id === id);
  if (!cohort) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("learner")
    .select("id, full_name, email, peer_cohort_joined_at, invited_by_learner_id")
    .eq("peer_cohort_id", id)
    .order("peer_cohort_joined_at", { ascending: true });
  const rows =
    (data as Array<{
      id: string;
      full_name: string | null;
      email: string | null;
      peer_cohort_joined_at: string | null;
      invited_by_learner_id: string | null;
    }> | null) ?? [];

  const inviterIds = [...new Set(rows.map((r) => r.invited_by_learner_id).filter(Boolean) as string[])];
  const inviterRows = inviterIds.length
    ? (((await admin.from("learner").select("id, full_name").in("id", inviterIds)).data as Array<{
        id: string;
        full_name: string | null;
      }> | null) ?? [])
    : [];
  const inviterName = new Map(inviterRows.map((l) => [l.id, l.full_name]));

  const done = new Map<string, number>();
  for (const s of await completedSessionsOf(admin, rows.map((r) => r.id))) {
    for (const p of [s.requester_learner_id, s.partner_learner_id]) done.set(p, (done.get(p) ?? 0) + 1);
  }

  return {
    cohort,
    members: rows.map((r) => ({
      id: r.id,
      full_name: r.full_name,
      email: r.email,
      joined_at: r.peer_cohort_joined_at,
      invited_by: r.invited_by_learner_id ? (inviterName.get(r.invited_by_learner_id) ?? "—") : null,
      mocks_done: done.get(r.id) ?? 0,
    })),
  };
}
