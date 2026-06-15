import { createAdminClient } from "@/lib/supabase/admin";
import { filterEligible } from "./eligibility.ts";
import type { Learner, RequestRow } from "./types.ts";

// DETERMINISTIC eligible-candidate count per request — the hard-filter baseline
// only (NO scoring, NO AI). Loads the requester + pool ONCE, then filters each
// request against it. Server-only (service-role; bypasses RLS to see the pool).
const COLS = "id, country, consent_status, participation_mode, deleted_at";

export async function countEligibleForRequests(
  requesterId: string,
  requests: RequestRow[],
): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  if (requests.length === 0) return out;

  const admin = createAdminClient();
  const { data: rq } = await admin.from("learner").select(COLS).eq("id", requesterId).single();
  const requester = (rq as unknown as Learner) ?? null;
  if (!requester) {
    for (const r of requests) out[r.id] = 0;
    return out;
  }
  const { data: poolRows } = await admin.from("learner").select(COLS).neq("id", requesterId);
  const pool = (poolRows as unknown as Learner[]) ?? [];

  for (const r of requests) out[r.id] = filterEligible(requester, r, pool).length;
  return out;
}
