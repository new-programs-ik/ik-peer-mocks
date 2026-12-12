import type { SupabaseClient } from "@supabase/supabase-js";

// SERVER/SCRIPT-ONLY (service-role client). The hard eligibility rules from
// eligibility.ts, applied IN THE DATABASE, so matching and the "potential
// matches" count only fetch/count learners who can actually be matched instead
// of downloading the whole learner table. KEEP IN SYNC with filterEligible
// (which still runs afterwards as the single source of truth).
//
// It also reads past the database's 1,000-rows-per-query limit. Before this,
// matching and the count silently saw only the first 1,000 learners.

type PoolRequester = { id: string; country: string | null; is_test_account?: boolean | null };
type PoolRequest = { cross_country_ok: boolean | null };

const PAGE_SIZE = 1000;

// A learner query narrowed to one request's eligible pool (mirrors filterEligible):
// not the requester, not deleted, consent not declined, participating (named or
// anonymous), reachable (signed in, or an email that isn't encrypted "v1:..."),
// not suspended, in the same group as the requester (test accounts only see test
// accounts; ordinary learners never see them), and same country unless the
// request is open to other countries.
export function eligiblePoolQuery(
  client: SupabaseClient,
  columns: string,
  requester: PoolRequester,
  request: PoolRequest,
  options?: { count: "exact"; head: boolean },
) {
  let q = client
    .from("learner")
    .select(columns, options)
    .neq("id", requester.id)
    .is("deleted_at", null)
    .or("consent_status.is.null,consent_status.neq.declined")
    .in("participation_mode", ["named", "anonymous"])
    .or('auth_user_id.not.is.null,email.not.ilike."v1:*"')
    .not("suspended", "is", true)
    .eq("is_test_account", requester.is_test_account === true);
  if (!request.cross_country_ok && requester.country) {
    q = q.eq("country", requester.country);
  }
  return q;
}

// Every eligible learner, read page by page (stable order by id).
export async function fetchEligiblePool<T>(
  client: SupabaseClient,
  columns: string,
  requester: PoolRequester,
  request: PoolRequest,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await eligiblePoolQuery(client, columns, requester, request)
      .order("id")
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(`Failed to load candidate pool: ${error.message}`);
    const rows = (data ?? []) as unknown as T[];
    out.push(...rows);
    if (rows.length < PAGE_SIZE) break;
  }
  return out;
}
