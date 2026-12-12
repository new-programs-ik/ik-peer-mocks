import { createAdminClient } from "@/lib/supabase/admin";
import { eligiblePoolQuery } from "./pool.ts";
import type { RequestRow } from "./types.ts";

// DETERMINISTIC eligible-candidate count per request — the hard-filter baseline
// only (NO scoring, NO AI). Counted inside the database with the same rules as
// filterEligible (see pool.ts), so it is exact past the 1,000-row read limit and
// never downloads the learner table. The only thing that varies between a
// learner's requests is "open to other countries?", so at most two counts run.
// Server-only (service-role; bypasses RLS to see the pool).
export async function countEligibleForRequests(
  requesterId: string,
  requests: RequestRow[],
): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  if (requests.length === 0) return out;

  const admin = createAdminClient();
  const { data: rq } = await admin
    .from("learner")
    .select("id, country, is_test_account")
    .eq("id", requesterId)
    .single();
  const requester =
    (rq as { id: string; country: string | null; is_test_account: boolean | null } | null) ?? null;
  if (!requester) {
    for (const r of requests) out[r.id] = 0;
    return out;
  }

  const scopes = [...new Set(requests.map((r) => !!r.cross_country_ok))];
  const counts = new Map<boolean, number>();
  await Promise.all(
    scopes.map(async (crossCountry) => {
      const { count } = await eligiblePoolQuery(
        admin,
        "id",
        requester,
        { cross_country_ok: crossCountry },
        { count: "exact", head: true },
      );
      counts.set(crossCountry, count ?? 0);
    }),
  );

  for (const r of requests) out[r.id] = counts.get(!!r.cross_country_ok) ?? 0;
  return out;
}
