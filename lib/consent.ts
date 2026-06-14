import type { createClient } from "@/utils/supabase/server";

// The version of the Code of Conduct / Terms a learner agrees to. Bump when the
// policy text changes so consent_version records exactly what they accepted.
export const CONSENT_VERSION = "v1";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export type ConsentGate =
  | { ok: true; learnerId: string }
  | { ok: false; reason: "consent_required" | "no_learner" };

// Server-side gate for every PARTICIPATING action. A learner may participate
// only once they've agreed and chosen a participating mode (named|anonymous).
// Returns 'consent_required' otherwise — the UI routes them to /consent.
export async function requireConsent(supabase: ServerClient): Promise<ConsentGate> {
  const { data } = await supabase
    .from("learner")
    .select("id, consent_status, participation_mode")
    .limit(1);
  const row = data?.[0] as
    | { id: string; consent_status: string | null; participation_mode: string | null }
    | undefined;
  if (!row) return { ok: false, reason: "no_learner" };
  if (
    row.consent_status !== "agreed" ||
    (row.participation_mode !== "named" && row.participation_mode !== "anonymous")
  ) {
    return { ok: false, reason: "consent_required" };
  }
  return { ok: true, learnerId: row.id };
}
