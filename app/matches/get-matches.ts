// SERVER-ONLY. Resolves a request's match suggestions for its owner, LAZILY by
// tier (top 5, then 6–10, then 11–15) with a 24h cache. Tiers are computed only
// when requested (saves AI tokens) and each computed tier is cached so a re-open
// within the window doesn't recompute/re-charge. Never import into client code —
// used by the loadSuggestionTiers server action.
//
// CACHE SHAPE: request_suggestions_cache.results = { tiers: Tier[] } where a Tier
// is { source, matches }. The row's `computed_at` is the GENERATION time (tier 0)
// — used for the 24h staleness check and the "as of" label; appending a later
// tier does NOT reset it. Editing the request deletes the row (existing 4c
// invalidation), which resets the view to "top 5 only" on next open.

import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { findMatches, type EnrichedMatch } from "@/lib/matching/index";
import { MODEL } from "@/lib/ai/client";
import { PROMPT_VERSION } from "@/prompts/matching-agent.v3";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const TIER_SIZE = 5;
export const MAX_TIERS = 3; // top 5 + 2 reveals = up to 15

type Tier = { source: string; matches: EnrichedMatch[] };

export type TiersView =
  | {
      state: "ok";
      tiers: EnrichedMatch[][];
      source: string;
      computedAt: string;
      canRevealMore: boolean;
      // People already invited to this request who haven't answered yet:
      // invitee learner id -> invitation id.
      invited: Record<string, string>;
    }
  | { state: "not_found" }
  | { state: "error"; message: string };

// The owner's own unanswered invitations for this request, read LIVE under the
// owner's session (RLS lets a learner see invitations they sent). The cards use
// it to say "Invited" and offer Withdraw after a page reload. It can never fail
// the suggestions: on any error it is simply empty.
async function pendingInvites(
  supabase: Awaited<ReturnType<typeof createClient>>,
  requestId: string,
): Promise<Record<string, string>> {
  const { data, error } = await supabase
    .from("invitation")
    .select("id, invitee_learner_id")
    .eq("request_id", requestId)
    .eq("status", "pending")
    .eq("origin", "requester_invite");
  if (error || !data) return {};
  const out: Record<string, string> = {};
  for (const row of data as Array<{ id: string; invitee_learner_id: string | null }>) {
    if (row.invitee_learner_id) out[row.invitee_learner_id] = row.id;
  }
  return out;
}

// Ensure tiers 0..(wantTiers-1) are computed for this request, computing+caching
// any missing ones on demand. Ownership enforced via the user's session client.
export async function getSuggestionTiers(
  requestId: string,
  wantTiers: number,
): Promise<TiersView> {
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

  // Load the cached generation (owner-read RLS). Use it only if fresh (<24h).
  const { data: cache } = await supabase
    .from("request_suggestions_cache")
    .select("results, computed_at")
    .eq("request_id", requestId)
    .maybeSingle();

  let tiers: Tier[] = [];
  let genComputedAt: string | null = null;
  if (
    cache &&
    Date.now() - new Date(cache.computed_at as string).getTime() < CACHE_TTL_MS
  ) {
    tiers = ((cache.results as { tiers?: Tier[] } | null)?.tiers ?? []).slice();
    genComputedAt = cache.computed_at as string;
  }
  // Stale or missing → start a fresh generation (tiers = [], computedAt unset).

  const target = Math.min(Math.max(wantTiers, 1), MAX_TIERS);
  let changed = false;

  try {
    while (tiers.length < target) {
      const excludeIds = tiers.flatMap((t) => t.matches.map((m) => m.id));
      const result = await findMatches(requestId, {
        useAi: true,
        limit: TIER_SIZE,
        excludeIds,
      });
      if (result.matches.length === 0) break; // pool exhausted — no more tiers
      if (tiers.length === 0) genComputedAt = new Date().toISOString();
      tiers.push({ source: result.source, matches: result.matches });
      changed = true;
      if (result.matches.length < TIER_SIZE) break; // partial last tier → stop
    }
  } catch (err) {
    if (tiers.length === 0) {
      // The real cause is for the logs; the panel shows a plain sentence and
      // tries again the next time it is opened.
      console.error("[suggestions] could not build the list:", err instanceof Error ? err.message : err);
      return { state: "error", message: "We couldn't load suggestions just now. Try again in a moment." };
    }
    // Keep whatever we already have if a later tier fails.
  }

  if (changed && genComputedAt) {
    try {
      const admin = createAdminClient();
      const nowIso = new Date().toISOString();
      await admin.from("request_suggestions_cache").upsert(
        {
          request_id: requestId,
          results: { tiers },
          model: MODEL,
          prompt_version: PROMPT_VERSION,
          computed_at: genComputedAt, // generation start (tier 0) — not bumped
          updated_at: nowIso,
        },
        { onConflict: "request_id" },
      );
    } catch (e) {
      console.error("[suggestions-cache] write failed:", e instanceof Error ? e.message : e);
    }
  }

  if (tiers.length === 0) {
    // No eligible candidates at all.
    return {
      state: "ok",
      tiers: [],
      source: "ai",
      computedAt: genComputedAt ?? new Date().toISOString(),
      canRevealMore: false,
      invited: {},
    };
  }

  const lastFull = tiers[tiers.length - 1].matches.length === TIER_SIZE;
  const canRevealMore = tiers.length < MAX_TIERS && lastFull;

  return {
    state: "ok",
    tiers: tiers.map((t) => t.matches),
    source: tiers[0].source,
    computedAt: genComputedAt ?? (cache?.computed_at as string),
    canRevealMore,
    invited: await pendingInvites(supabase, requestId),
  };
}
