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
  | "resolve_dispute";

// Write one admin_audit_log row (service-role; best-effort — never throws so an
// audit hiccup can't break an admin view/action). Identity-exposing views and
// every management action call this.
export async function logAdmin(
  adminLearnerId: string,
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
