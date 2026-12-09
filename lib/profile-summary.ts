// SERVER-ONLY. Keeps a member's AI profile summary (learner.normalized_profile)
// up to date inside the app, so nobody has to run the batch script for people
// who join through the app.
//
// Runs the same Onboarding agent as scripts/run-onboarding-agent.ts, with one
// difference: the member's OWN domain answers always win. The batch runner lets
// the AI pick the canonical domains (imported answers are messy free text); a
// member picked theirs from the canonical list, so we copy their picks into the
// stored output instead of the AI's. The AI still provides the seniority, the
// one-line summary partners see, and the specialties.
//
// Called after a profile save (app/onboarding/actions.ts) and, as a catch-up,
// from Home for members whose summary is missing, came from the import, or was
// a rule-based stand-in written while the AI was unreachable.

import { createAdminClient } from "@/lib/supabase/admin";
import { normalizeLearner, type LearnerRow, type NormalizeResult } from "@/lib/agents/onboarding";
import { canonicalOrOther, toCanonicalDomain } from "@/lib/domains";

// Marks a summary written by this module (from the member's own saved profile).
export const MEMBER_SUMMARY_BASIS = "member";

export type MemberSummary = NormalizeResult & { basis: typeof MEMBER_SUMMARY_BASIS };

const COLUMNS =
  "full_name, primary_language, language_skill, total_experience_years, " +
  "primary_domain, primary_domain_years, secondary_domain, role_domain, target_domain, " +
  "wants_switch, recent_company, recent_title, recent_level, tech_stack, target_companies, " +
  "education, li_headline, li_current_title, li_current_company, li_skills, li_experience, li_education";

// Whether a stored summary should be (re)written from the member's profile:
// none yet, written by the import batch (may carry domains the member has since
// changed), or a stand-in from a temporary AI outage.
export function summaryNeedsRefresh(stored: unknown): boolean {
  if (!stored || typeof stored !== "object") return true;
  const s = stored as { basis?: unknown; failure_kind?: unknown };
  if (s.basis !== MEMBER_SUMMARY_BASIS) return true;
  return s.failure_kind === "transient";
}

// Copy the member's own domain picks over whatever the agent returned.
export function withOwnDomains(result: NormalizeResult, row: LearnerRow): MemberSummary {
  return {
    ...result,
    basis: MEMBER_SUMMARY_BASIS,
    output: {
      ...result.output,
      normalized_primary_domain: canonicalOrOther(row.primary_domain),
      normalized_secondary_domain: toCanonicalDomain(row.secondary_domain),
      normalized_role_domain: toCanonicalDomain(row.role_domain),
    },
  };
}

// Write a fresh summary for one learner. Never throws: a failure is logged and
// the profile save (or page) that triggered it is unaffected. If the AI is
// unreachable, the agent's rule-based stand-in is stored (tagged "transient")
// and Home retries on the member's next visit.
export async function refreshProfileSummary(learnerId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: row, error } = await admin
      .from("learner")
      .select(COLUMNS)
      .eq("id", learnerId)
      .single();
    if (error || !row) {
      console.error(`[summary] could not read learner ${learnerId}: ${error?.message ?? "not found"}`);
      return;
    }

    const learner = row as unknown as LearnerRow;
    const summary = withOwnDomains(await normalizeLearner(learner), learner);

    const { error: upErr } = await admin
      .from("learner")
      .update({ normalized_profile: summary, normalized_at: new Date().toISOString() })
      .eq("id", learnerId);
    if (upErr) {
      console.error(`[summary] could not save summary for ${learnerId}: ${upErr.message}`);
      return;
    }
    console.log(
      `[summary] ${learnerId} → ${summary.source}${summary.failure_kind ? `:${summary.failure_kind}` : ""}`,
    );
  } catch (err) {
    console.error("[summary] failed:", err instanceof Error ? err.message : err);
  }
}
