// SERVER-ONLY. Resolves a request's match suggestions for its owner, with a
// 24h cache. Touches the matching engine (service-role) and the cache. Never
// import into a client component — it's used by the loadMatches server action.

import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { findMatches, SUGGESTIONS_DEPTH, type EnrichedMatch } from "@/lib/matching/index";
import { MODEL } from "@/lib/ai/client";
import { PROMPT_VERSION } from "@/prompts/matching-agent.v2";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export type MatchesView =
  | { state: "ok"; matches: EnrichedMatch[]; source: string; computedAt: string }
  | { state: "not_found" }
  | { state: "error"; message: string };

type CachedBlob = { source: string; matches: EnrichedMatch[] };

// Ownership is enforced by loading the request with the USER's session client
// (own-row RLS) and asserting requester_id === the caller's learner id.
export async function getMatchesForOwner(
  requestId: string,
  opts?: { forceRefresh?: boolean },
): Promise<MatchesView> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { state: "not_found" };

  const { data: learners } = await supabase.from("learner").select("id");
  const myLearnerId = learners?.[0]?.id as string | undefined;
  if (!myLearnerId) return { state: "not_found" };

  const { data: owned } = await supabase
    .from("request")
    .select("id, requester_id")
    .eq("id", requestId);
  const reqRow = owned?.[0];
  if (!reqRow || (reqRow.requester_id as string) !== myLearnerId) {
    return { state: "not_found" };
  }

  // Serve fresh cache (owner-read RLS) unless a refresh is forced.
  if (!opts?.forceRefresh) {
    const { data: cache } = await supabase
      .from("request_suggestions_cache")
      .select("results, computed_at")
      .eq("request_id", requestId)
      .maybeSingle();
    if (cache && Date.now() - new Date(cache.computed_at as string).getTime() < CACHE_TTL_MS) {
      const blob = cache.results as CachedBlob;
      return {
        state: "ok",
        matches: blob.matches ?? [],
        source: blob.source ?? "ai",
        computedAt: cache.computed_at as string,
      };
    }
  }

  // Recompute and store.
  try {
    const result = await findMatches(requestId, { useAi: true, limit: SUGGESTIONS_DEPTH });
    const computedAt = new Date().toISOString();
    try {
      const admin = createAdminClient();
      await admin.from("request_suggestions_cache").upsert(
        {
          request_id: requestId,
          results: { source: result.source, matches: result.matches },
          model: MODEL,
          prompt_version: PROMPT_VERSION,
          computed_at: computedAt,
          updated_at: computedAt,
        },
        { onConflict: "request_id" },
      );
    } catch (e) {
      console.error("[suggestions-cache] write failed:", e instanceof Error ? e.message : e);
    }
    return { state: "ok", matches: result.matches, source: result.source, computedAt };
  } catch (err) {
    return { state: "error", message: err instanceof Error ? err.message : String(err) };
  }
}
