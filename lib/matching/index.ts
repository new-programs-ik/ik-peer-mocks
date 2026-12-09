import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { filterEligible } from "./eligibility.ts";
import { fetchEligiblePool } from "./pool.ts";
import { scoreCandidate, normalizeScore } from "./score.ts";
import { aiRankCandidates, type ShortlistEntry } from "./ai-score.ts";
import { combineScores, confidenceFor, type ConfidenceLabel } from "./confidence.ts";
import { candidateSeniority, candidatePrimaryDomain, type Learner, type RequestRow } from "./types.ts";
import { displayNameFor } from "../display-name.ts";
import type { Usage } from "../ai/structured.ts";

// SERVER/SCRIPT-ONLY. Uses the service-role key. Never import into client code.

const LEARNER_COLUMNS =
  "id, full_name, country, primary_language, primary_domain, secondary_domain, role_domain, " +
  "target_domain, total_experience_years, recent_company, recent_title, target_companies, tech_stack, " +
  "normalized_profile, linkedin_url, consent_status, participation_mode, deleted_at, " +
  "email, auth_user_id"; // reachability check only; never sent to the browser

// How many deterministic top candidates the AI re-ranks. Tunable.
export const AI_SHORTLIST_SIZE = 12;

// Reliability is looked up in batches of ids so no single request address gets
// too long (thousands of ids in one URL can be rejected by the API gateway).
const RELIABILITY_CHUNK = 200;

const NO_USAGE: Usage = { prompt: 0, completion: 0, total: 0 };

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

export type EnrichedMatch = {
  id: string;
  name: string | null;
  domain: string | null;
  seniority: string;
  country: string | null;
  reasons: string[]; // deterministic reason strings
  rawScore: number; // raw deterministic points
  normalizedDeterministic: number; // raw normalized to 0-100
  aiRelevance: number | null; // AI 0-100 (null on fallback/deterministic)
  finalScore: number; // combined 0-100
  confidence: ConfidenceLabel; // bracketed off finalScore
  rationale: string | null; // AI rationale (null on fallback/deterministic)
  reliabilityTier: string | null; // "Excellent"|"Good"|"Mixed"|"Low"|"New"|null
  reliabilityCompleted: number | null; // completed session count
  linkedinUrl: string | null; // hidden for anonymous candidates (pre-booking)
};

export type FindMatchesResult = {
  request: RequestRow;
  requester: Learner;
  poolSize: number;
  eligibleCount: number;
  source: "deterministic" | "ai" | "fallback";
  usage: Usage;
  matches: EnrichedMatch[];
};

export type FindMatchesOptions = {
  useAi?: boolean;
  limit?: number;
  // Candidate ids to exclude from the pool (already-shown tiers). Lets the
  // caller fetch the NEXT ranked tier over the same pool with the same scoring.
  excludeIds?: string[];
};

// Build an EnrichedMatch from a scored shortlist entry + optional AI fields.
function toMatch(
  entry: ShortlistEntry,
  aiRelevance: number | null,
  rationale: string | null,
): EnrichedMatch {
  const c = entry.learner;
  const normalizedDeterministic = normalizeScore(entry.score);
  const finalScore = combineScores(normalizedDeterministic, aiRelevance);
  // Pre-booking (browsing/matching) context: anonymous candidates hide name +
  // LinkedIn until a session is booked.
  const anonymous = c.participation_mode === "anonymous";
  return {
    id: c.id,
    // Anonymous candidates are shown as "IK Learner" pre-booking; real name is
    // revealed to the partner once a session is booked (session detail/calendar).
    name: displayNameFor({
      realName: c.full_name,
      participationMode: c.participation_mode,
      revealed: false,
    }),
    linkedinUrl: anonymous ? null : c.linkedin_url ?? null,
    // Canonical machine value; the UI labels it via lib/domains.
    domain: candidatePrimaryDomain(c),
    seniority: candidateSeniority(c),
    country: c.country,
    reasons: entry.reasons,
    rawScore: entry.score,
    normalizedDeterministic,
    aiRelevance,
    finalScore,
    confidence: confidenceFor(finalScore),
    rationale,
    reliabilityTier: c.reliability_tier ?? null,
    reliabilityCompleted: c.reliability_completed ?? null,
  };
}

export async function findMatches(
  requestId: string,
  options: FindMatchesOptions = {},
): Promise<FindMatchesResult> {
  const { useAi = false, limit = 10, excludeIds } = options;
  const supabase = getServiceClient();
  const exclude = new Set(excludeIds ?? []);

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

  // 2. Candidate pool: learners who pass the hard eligibility rules, filtered
  //    in the database and read across all pages (see pool.ts). poolSize below
  //    therefore counts this pre-filtered pool, not the whole learner table.
  const poolRows = await fetchEligiblePool<Learner>(
    supabase,
    LEARNER_COLUMNS,
    { id: request.requester_id, country: requester.country },
    request,
  );
  // Drop already-shown candidates (prior tiers) so we return the NEXT ranked set.
  const pool = poolRows.filter((p) => !exclude.has(p.id));

  // Attach reliability (score/tier/completed) to each candidate.
  const ids = pool.map((p) => p.id);
  if (ids.length > 0) {
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += RELIABILITY_CHUNK) {
      chunks.push(ids.slice(i, i + RELIABILITY_CHUNK));
    }
    const relResults = await Promise.all(
      chunks.map((chunk) =>
        supabase
          .from("reliability")
          .select("learner_id, score, tier, completed_count")
          .in("learner_id", chunk),
      ),
    );
    const relRows = relResults.flatMap((r) => r.data ?? []);
    const relMap = new Map(
      relRows.map((r) => [
        r.learner_id as string,
        r as { score: number | null; tier: string | null; completed_count: number | null },
      ]),
    );
    for (const c of pool) {
      const r = relMap.get(c.id);
      c.reliability_score = r?.score ?? null;
      c.reliability_tier = r?.tier ?? null;
      c.reliability_completed = r?.completed_count ?? null;
    }
  }

  // 3. Hard filter, then deterministic soft score.
  const eligible = filterEligible(requester, request, pool);
  const scored: ShortlistEntry[] = eligible.map((c) => {
    const { score, reasons } = scoreCandidate(requester, request, c);
    return { learner: c, score, reasons };
  });
  scored.sort((a, b) => b.score - a.score);

  const base = {
    request,
    requester,
    poolSize: pool.length,
    eligibleCount: eligible.length,
  };

  // Deterministic-only (default): confidence brackets off the normalized score.
  if (!useAi) {
    return {
      ...base,
      source: "deterministic",
      usage: NO_USAGE,
      matches: scored.slice(0, limit).map((e) => toMatch(e, null, null)),
    };
  }

  // AI re-ranking: feed the deterministic top-N as the shortlist.
  const shortlist = scored.slice(0, AI_SHORTLIST_SIZE);
  try {
    const { ranked, usage } = await aiRankCandidates(requester, request, shortlist);
    const byId = new Map(shortlist.map((e) => [e.learner.id, e]));
    // ids were validated against the shortlist inside aiRankCandidates.
    const aiMatches = ranked
      .map((m) => toMatch(byId.get(m.candidate_id)!, m.relevance_score, m.rationale))
      .sort((a, b) => b.finalScore - a.finalScore);
    // Deeper list (one AI pass, same scoring): the AI-ranked head, then the rest
    // of the deterministic order fills the ranks the AI didn't pick — a longer
    // slice of the same ranking, NOT a re-roll.
    const aiIds = new Set(aiMatches.map((m) => m.id));
    const tail = scored
      .filter((e) => !aiIds.has(e.learner.id))
      .map((e) => toMatch(e, null, null));
    const matches = [...aiMatches, ...tail].slice(0, limit);
    return { ...base, source: "ai", usage, matches };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[matching] AI re-ranking failed, falling back to deterministic: ${msg}`);
    return {
      ...base,
      source: "fallback",
      usage: NO_USAGE,
      matches: scored.slice(0, limit).map((e) => toMatch(e, null, null)),
    };
  }
}
