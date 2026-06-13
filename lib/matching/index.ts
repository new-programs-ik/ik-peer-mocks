import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { filterEligible } from "./eligibility.ts";
import { scoreCandidate } from "./score.ts";
import { candidateSeniority, type Learner, type RequestRow, type ScoredCandidate } from "./types.ts";

// SERVER/SCRIPT-ONLY. Uses the service-role key. Never import into client code.

const LEARNER_COLUMNS =
  "id, full_name, country, primary_language, primary_domain, secondary_domain, role_domain, " +
  "target_domain, total_experience_years, recent_company, target_companies, tech_stack, normalized_profile";

// Build a service-role Supabase client (bypasses RLS — server-side only).
export function getServiceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing env. Need NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (server-side only).",
    );
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export type FindMatchesResult = {
  request: RequestRow;
  requester: Learner;
  poolSize: number;
  eligibleCount: number;
  matches: ScoredCandidate[];
};

// Find ranked matches for a request. Loads the request + requester, takes the
// whole learner pool (minus the requester) as candidates, applies the hard
// eligibility filter, scores the survivors, and returns the top `limit`.
export async function findMatches(requestId: string, limit = 10): Promise<FindMatchesResult> {
  const supabase = getServiceClient();

  // 1. Request + requester.
  const { data: reqRow, error: reqErr } = await supabase
    .from("request")
    .select(
      "id, requester_id, topic, role_domain, target_company, level, interview_types, cross_country_ok, status",
    )
    .eq("id", requestId)
    .single();
  if (reqErr || !reqRow) {
    throw new Error(`Request ${requestId} not found: ${reqErr?.message ?? "no row"}`);
  }
  const request = reqRow as RequestRow;

  const { data: requesterRow, error: rqErr } = await supabase
    .from("learner")
    .select(LEARNER_COLUMNS)
    .eq("id", request.requester_id)
    .single();
  if (rqErr || !requesterRow) {
    throw new Error(`Requester ${request.requester_id} not found: ${rqErr?.message ?? "no row"}`);
  }
  const requester = requesterRow as unknown as Learner;

  // 2. Candidate pool: everyone except the requester.
  const { data: poolRows, error: poolErr } = await supabase
    .from("learner")
    .select(LEARNER_COLUMNS)
    .neq("id", request.requester_id);
  if (poolErr) {
    throw new Error(`Failed to load candidate pool: ${poolErr.message}`);
  }
  const pool = (poolRows as unknown as Learner[]) ?? [];

  // 3. Hard filter, then soft score.
  const eligible = filterEligible(requester, request, pool);
  const scored = eligible.map((c) => {
    const { score, reasons } = scoreCandidate(requester, request, c);
    const item: ScoredCandidate = {
      id: c.id,
      name: c.full_name,
      domain: c.primary_domain,
      seniority: candidateSeniority(c),
      country: c.country,
      score,
      reasons,
    };
    return item;
  });

  // 4. Sort by score desc and take the top `limit`.
  scored.sort((a, b) => b.score - a.score);

  return {
    request,
    requester,
    poolSize: pool.length,
    eligibleCount: eligible.length,
    matches: scored.slice(0, limit),
  };
}
