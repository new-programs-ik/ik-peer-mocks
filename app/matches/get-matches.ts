// SERVER-ONLY. This module touches the matching engine, which creates a
// service-role Supabase client (bypasses RLS). It must never be imported into a
// client component. It's only imported by the /matches server component.

import { createClient } from "@/utils/supabase/server";
import { findMatches, type FindMatchesResult } from "@/lib/matching/index";

export type MatchesView =
  | { state: "no_learner" }
  | { state: "no_request" }
  | { state: "not_found" }
  | { state: "error"; message: string }
  | { state: "ok"; result: FindMatchesResult };

// Resolve which request to show matches for, verify the signed-in user OWNS it,
// then run AI matching server-side. Ownership is enforced two ways: the request
// is loaded with the USER's session client (own-row RLS returns only their
// requests), and we also assert requester_id === the caller's learner id.
export async function getMatchesForOwner(requestId?: string): Promise<MatchesView> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { state: "no_learner" };

  // The caller's own learner row (own-row SELECT policy).
  const { data: learners } = await supabase.from("learner").select("id");
  const learner = learners?.[0] ?? null;
  if (!learner) return { state: "no_learner" };
  const myLearnerId = learner.id as string;

  // Pick the request: explicit id, else the most recent open one they own.
  let rid = requestId;
  if (!rid) {
    const { data: open } = await supabase
      .from("request")
      .select("id")
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(1);
    if (!open || open.length === 0) return { state: "no_request" };
    rid = open[0].id as string;
  }

  // Ownership check. RLS already restricts this select to the caller's own
  // requests, so a foreign/missing id returns nothing; we double-check anyway.
  const { data: owned } = await supabase
    .from("request")
    .select("id, requester_id")
    .eq("id", rid);
  const reqRow = owned?.[0] ?? null;
  if (!reqRow || (reqRow.requester_id as string) !== myLearnerId) {
    return { state: "not_found" };
  }

  // Ownership confirmed — run AI matching with the service-role engine.
  try {
    const result = await findMatches(rid, { useAi: true, limit: 5 });
    return { state: "ok", result };
  } catch (err) {
    return { state: "error", message: err instanceof Error ? err.message : String(err) };
  }
}
