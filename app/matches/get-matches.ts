// SERVER-ONLY. Resolves a request's match suggestions for its owner, LAZILY by
// tier (top 5, then 6–10, then 11–15) with a 24h cache. Tiers are computed only
// when requested (saves AI tokens) and each computed tier is cached so a re-open
// within the window doesn't recompute/re-charge. Never import into client code —
// used by the loadSuggestionTiers server action.
//
// CACHE SHAPE: request_suggestions_cache.results = { tiers: Tier[], left } where a
// Tier is { source, matches } and `left` is how many people could still be
// suggested after the latest tier (counted when that tier was built; absent on
// rows saved before 2026-12-13). `left` decides whether "Show next 5" is
// offered: see lib/suggestion-tiers.ts. The row's `computed_at` is the GENERATION time (tier 0)
// — used for the 24h staleness check and the "as of" label; appending a later
// tier does NOT reset it. Editing the request deletes the row (existing 4c
// invalidation), which resets the view to "top 5 only" on next open.

import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { findMatches, type EnrichedMatch } from "@/lib/matching/index";
import { MODEL } from "@/lib/ai/client";
import { PROMPT_VERSION } from "@/prompts/matching-agent.v3";
import { TIER_SIZE, canRevealMore, fillTiers, readLeft } from "@/lib/suggestion-tiers";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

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

  // What the cache holds, if it is still fresh: the tiers built so far and how
  // many people were left after the latest (null = not recorded).
  let saved: { tiers: Tier[]; left: number | null } = { tiers: [], left: null };
  let genComputedAt: string | null = null;
  if (
    cache &&
    Date.now() - new Date(cache.computed_at as string).getTime() < CACHE_TTL_MS
  ) {
    saved = {
      tiers: (cache.results as { tiers?: Tier[] } | null)?.tiers ?? [],
      left: readLeft(cache.results),
    };
    genComputedAt = cache.computed_at as string;
  }
  // Stale or missing → start a fresh generation (no tiers, computedAt unset).

  // Build the tiers still missing (the rules, incl. when to stop, are in
  // lib/suggestion-tiers.ts). findMatches counts who can be suggested after the
  // earlier tiers are set aside, which is how "nobody left" is known.
  const built = await fillTiers<EnrichedMatch>(saved, wantTiers, async (excludeIds) => {
    const result = await findMatches(requestId, { useAi: true, limit: TIER_SIZE, excludeIds });
    return { source: result.source, matches: result.matches, eligibleCount: result.eligibleCount };
  });
  const { tiers, left, changed } = built;
  if (built.error) {
    // The real cause is for the logs. With nothing to show, the panel gets a
    // plain sentence and tries again the next time it is opened; if only a
    // later tier failed, the tiers already built are kept and shown.
    console.error(
      "[suggestions] could not build the list:",
      built.error instanceof Error ? built.error.message : built.error,
    );
    if (tiers.length === 0) {
      return { state: "error", message: "We couldn't load suggestions just now. Try again in a moment." };
    }
  }
  // A first tier was just built: this generation starts now.
  if (saved.tiers.length === 0 && tiers.length > 0) genComputedAt = new Date().toISOString();

  if (changed && genComputedAt) {
    try {
      const admin = createAdminClient();
      const nowIso = new Date().toISOString();
      await admin.from("request_suggestions_cache").upsert(
        {
          request_id: requestId,
          results: { tiers, left },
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

  return {
    state: "ok",
    tiers: tiers.map((t) => t.matches),
    source: tiers[0].source,
    computedAt: genComputedAt ?? (cache?.computed_at as string),
    canRevealMore: canRevealMore(
      tiers.map((t) => t.matches.length),
      left,
    ),
    invited: await pendingInvites(supabase, requestId),
  };
}
