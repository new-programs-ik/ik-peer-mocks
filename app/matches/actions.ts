"use server";

import { getMatchesForOwner } from "./get-matches";
import type { LoadResult } from "./types";

// Load one request's suggestions on demand (cached; pass forceRefresh to
// recompute). Ownership is enforced inside getMatchesForOwner.
export async function loadMatches(
  requestId: string,
  forceRefresh = false,
): Promise<LoadResult> {
  const view = await getMatchesForOwner(requestId, { forceRefresh });
  if (view.state === "ok") {
    return {
      ok: true,
      source: view.source as "deterministic" | "ai" | "fallback",
      matches: view.matches,
      computedAt: view.computedAt,
    };
  }
  if (view.state === "error") {
    return { ok: false, kind: "error", message: view.message };
  }
  return { ok: false, kind: "not_found" };
}
