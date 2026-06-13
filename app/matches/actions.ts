"use server";

import { getMatchesForOwner } from "./get-matches";
import type { LoadResult } from "./types";

// Server action: load one request's matches on demand. Ownership is enforced
// inside getMatchesForOwner (own-row RLS + requester_id check), so a learner can
// only ever load matches for a request that's theirs.
export async function loadMatches(requestId: string): Promise<LoadResult> {
  const view = await getMatchesForOwner(requestId);
  if (view.state === "ok") {
    return { ok: true, source: view.result.source, matches: view.result.matches };
  }
  if (view.state === "error") {
    return { ok: false, kind: "error", message: view.message };
  }
  // not_found / no_request / no_learner — all treated as "not yours / missing".
  return { ok: false, kind: "not_found" };
}
