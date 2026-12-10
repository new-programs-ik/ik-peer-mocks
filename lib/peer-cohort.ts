import type { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// SERVER-ONLY helpers for peer cohorts (spec 2026-12-11).

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export type MyCohort = {
  learnerId: string;
  cohort: { id: string; name: string; join_code: string; link_active: boolean } | null;
};

// The signed-in learner's own cohort (own-row read + the member-read policy on
// peer_cohort). null when there's no learner row yet.
export async function getMyCohort(supabase: ServerClient): Promise<MyCohort | null> {
  const { data } = await supabase.from("learner").select("id, peer_cohort_id").limit(1);
  const me = data?.[0] as { id: string; peer_cohort_id: string | null } | undefined;
  if (!me) return null;
  if (!me.peer_cohort_id) return { learnerId: me.id, cohort: null };
  const { data: c } = await supabase
    .from("peer_cohort")
    .select("id, name, join_code, link_active")
    .eq("id", me.peer_cohort_id)
    .maybeSingle();
  return { learnerId: me.id, cohort: (c as MyCohort["cohort"]) ?? null };
}

// Browse: open requests whose owner is in the viewer's cohort come first; the
// rest keep their order. Owners are looked up with the service-role client (the
// board feed doesn't expose them); nothing extra reaches the browser.
export async function sortBoardCohortFirst<T extends { request_id: string }>(
  rows: T[],
  cohortId: string,
): Promise<T[]> {
  if (rows.length === 0) return rows;
  const admin = createAdminClient();
  const { data: reqs } = await admin
    .from("request")
    .select("id, requester_id")
    .in("id", rows.map((r) => r.request_id));
  const ownerOf = new Map(
    ((reqs as Array<{ id: string; requester_id: string }> | null) ?? []).map((r) => [r.id, r.requester_id]),
  );
  const owners = [...new Set(ownerOf.values())];
  const inCohort = new Set<string>();
  if (owners.length > 0) {
    const { data: ls } = await admin.from("learner").select("id").in("id", owners).eq("peer_cohort_id", cohortId);
    for (const l of (ls as Array<{ id: string }> | null) ?? []) inCohort.add(l.id);
  }
  const same = (r: T) => inCohort.has(ownerOf.get(r.request_id) ?? "");
  return [...rows.filter(same), ...rows.filter((r) => !same(r))];
}
