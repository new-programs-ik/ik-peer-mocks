import type { createClient } from "@/utils/supabase/server";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export type SetupResult =
  | { ok: true; learnerId: string; status: string | null; summary: unknown }
  | { ok: false };

// Runs the sign-in "resolve-or-create" once and AWAITS it, so the caller can
// route AFTER setup completes (no error-screen flash, no manual refresh). Calls
// ensure_my_learner_row (link existing by email / create new) and reads the
// resulting row's status. Retries once to absorb any transient first-load
// moment. Returns ok:false only on a genuine failure (so the caller can show a
// brief "setting up…" state, never the scary error).
export async function ensureLearner(supabase: ServerClient): Promise<SetupResult> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const { data, error } = await supabase.rpc("ensure_my_learner_row");
    if (error) {
      console.error(`[setup] ensure_my_learner_row failed (attempt ${attempt}):`, error.message);
    }
    const row = (data as { learner_id: string; action: string }[] | null)?.[0];
    if (row?.learner_id) {
      const { data: ls } = await supabase
        .from("learner")
        .select("id, status, normalized_profile")
        .eq("id", row.learner_id)
        .maybeSingle();
      return {
        ok: true,
        learnerId: row.learner_id,
        status: (ls?.status as string | null) ?? null,
        // The stored AI profile summary, so Home can tell if it needs a refresh.
        summary: ls?.normalized_profile ?? null,
      };
    }
  }
  return { ok: false };
}

// Whether a learner still needs to complete onboarding (profile not yet
// confirmed). status becomes 'active' once they save the onboarding form.
export function needsOnboarding(status: string | null): boolean {
  return status !== "active";
}
