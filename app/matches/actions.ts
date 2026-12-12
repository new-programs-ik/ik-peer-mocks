"use server";

import { getSuggestionTiers } from "./get-matches";
import type { TieredResult } from "./types";

// Load one request's suggestion tiers on demand (lazy + cached). `wantTiers` is
// how many 5-card tiers the caller wants visible (1 = top 5, 2 = +ranks 6–10,
// 3 = +ranks 11–15). The server computes only the missing tiers and caches them.
// Ownership is enforced inside getSuggestionTiers.
export async function loadSuggestionTiers(
  requestId: string,
  wantTiers: number,
): Promise<TieredResult> {
  const view = await getSuggestionTiers(requestId, wantTiers);
  if (view.state === "ok") {
    return {
      ok: true,
      source: view.source as "deterministic" | "ai" | "fallback",
      tiers: view.tiers,
      computedAt: view.computedAt,
      canRevealMore: view.canRevealMore,
      invited: view.invited,
    };
  }
  if (view.state === "error") {
    return { ok: false, kind: "error", message: view.message };
  }
  return { ok: false, kind: "not_found" };
}
