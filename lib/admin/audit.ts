import { createAdminClient } from "@/lib/supabase/admin";

export type AdminAction =
  | "view_dashboard"
  | "view_directory"
  | "view_learner"
  | "view_pii"
  | "view_moderation"
  | "view_admins"
  | "grant_admin"
  | "revoke_admin"
  // Step 2 — intervention
  | "admin_cancel_session"
  | "suspend_user"
  | "unsuspend_user"
  | "remove_user_anonymize"
  | "remove_user_erase"
  | "resolve_dispute"
  // Pilot partners (0029)
  | "set_pilot_partner"
  | "unset_pilot_partner"
  // Test accounts (0034)
  | "set_test_account"
  | "unset_test_account"
  // Peer cohorts (0031)
  | "view_cohorts"
  | "create_cohort"
  | "set_cohort_link"
  | "move_learner_cohort"
  | "rename_cohort"
  | "delete_cohort"
  // "Send feedback" messages (Admin → Feedback)
  | "view_feedback"
  // Automatic (no admin involved; admin_learner_id is null)
  | "retire_duplicate_profile";

// Write one admin_audit_log row (service-role; best-effort — never throws so an
// audit hiccup can't break an admin view/action). Identity-exposing views and
// every management action call this. adminLearnerId is null for actions the
// app takes on its own (e.g. hiding a duplicate imported profile).
export async function logAdmin(
  adminLearnerId: string | null,
  action: AdminAction,
  opts?: { targetType?: string; targetId?: string | null; detail?: unknown },
): Promise<void> {
  try {
    const admin = createAdminClient();
    await admin.from("admin_audit_log").insert({
      admin_learner_id: adminLearnerId,
      action,
      target_type: opts?.targetType ?? null,
      target_id: opts?.targetId ?? null,
      detail: (opts?.detail as object | null) ?? null,
    });
  } catch (e) {
    console.error("[admin-audit] write failed:", e instanceof Error ? e.message : e);
  }
}
