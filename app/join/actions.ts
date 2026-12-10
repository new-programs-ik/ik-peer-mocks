"use server";

import { createClient } from "@/utils/supabase/server";
import { isUuid, normalizeJoinCode } from "@/lib/cohorts";

export type JoinResult = { ok: boolean; reason?: string; message?: string; cohortName?: string };

const JOIN_MESSAGES: Record<string, string> = {
  inactive: "This join link isn't active. Ask whoever shared it for a new one.",
  not_allowed: "Your account can't join a cohort right now.",
  no_learner: "Please sign in again.",
  needs_move: "You're in another cohort — reload this page to move.",
};

// Signed-in learner joins (or moves to) the cohort behind a join code.
export async function joinCohortAction(code: string, by: string | null, move: boolean): Promise<JoinResult> {
  const c = normalizeJoinCode(code);
  if (!c) return { ok: false, reason: "inactive", message: JOIN_MESSAGES.inactive };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("join_cohort", {
    p_code: c,
    p_by: isUuid(by) ? by : null,
    p_move: move,
  });
  if (error) return { ok: false, reason: "error", message: "Couldn't join. Please try again." };
  const r = data as { ok: boolean; reason?: string; cohort_name?: string };
  if (r.ok || r.reason === "already_member") return { ok: true, cohortName: r.cohort_name };
  return {
    ok: false,
    reason: r.reason,
    message: JOIN_MESSAGES[r.reason ?? ""] ?? "Couldn't join. Please try again.",
  };
}
