"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/utils/supabase/server";
import { requireAdminAction } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";
import { notifyAdminSessionCancelled } from "@/lib/email/notify";
import { syncCancelForSession } from "@/lib/calendar/sync";
import { eraseFeedbackOf } from "@/lib/product-feedback-store";

const PROTECTED_EMAIL = "new-programs@interviewkickstart.com";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type AdminMgmtResult = { ok: boolean; message: string };

// Friendly copy for the typed reason codes the admin SQL functions return.
const REASONS: Record<string, string> = {
  not_authorized: "You're not authorized.",
  reason_required: "Please provide a reason.",
  not_cancellable: "That session can't be cancelled (not scheduled).",
  protected_admin: "The primary admin is protected and can't be suspended or removed.",
  cannot_target_self: "You can't apply this to your own account.",
  last_admin: "You can't remove the last remaining admin.",
  already_suspended: "That learner is already suspended.",
  not_found: "That record wasn't found.",
  not_disputed: "That session isn't in a disputed state.",
  invalid_participant: "Pick one of the session's participants.",
  invalid_decision: "Invalid decision.",
};
const msgFor = (reason?: string) => REASONS[reason ?? ""] ?? "That action couldn't be completed.";

// Grant admin by email. If a learner row exists -> flag it; if not -> create a
// minimal pending placeholder flagged admin (so they're admin on sign-in via the
// resolve-or-create email match). All server-side behind the admin gate.
export async function grantAdmin(emailRaw: string): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };

  const email = (emailRaw ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { ok: false, message: "Please enter a valid email address." };

  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("learner")
    .select("id, is_admin")
    .ilike("email", email)
    .limit(1);
  const row = existing?.[0] as { id: string; is_admin: boolean | null } | undefined;

  let targetId: string;
  if (row) {
    if (row.is_admin) return { ok: false, message: "That learner is already an admin." };
    const { error } = await admin.from("learner").update({ is_admin: true }).eq("id", row.id);
    if (error) return { ok: false, message: `Couldn't grant admin: ${error.message}` };
    targetId = row.id;
  } else {
    const { data: created, error } = await admin
      .from("learner")
      .insert({ email, status: "unclaimed", is_admin: true })
      .select("id")
      .single();
    if (error || !created) return { ok: false, message: `Couldn't create admin: ${error?.message ?? "unknown"}` };
    targetId = created.id as string;
  }

  await logAdmin(gate.ctx.learnerId, "grant_admin", { targetType: "learner", targetId, detail: { email } });
  return { ok: true, message: `Granted admin to ${email}.` };
}

// Revoke admin from another admin, with guardrails: the protected first admin
// can't be revoked, and the last remaining admin can't be revoked (always >=1).
export async function revokeAdmin(learnerId: string): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };

  const admin = createAdminClient();

  const { data: target } = await admin
    .from("learner")
    .select("id, email, is_admin")
    .eq("id", learnerId)
    .maybeSingle();
  const t = target as { id: string; email: string | null; is_admin: boolean | null } | null;
  if (!t || !t.is_admin) return { ok: false, message: "That learner isn't an admin." };

  if ((t.email ?? "").trim().toLowerCase() === PROTECTED_EMAIL) {
    return { ok: false, message: "The primary admin is protected and can't be removed." };
  }

  const { count } = await admin
    .from("learner")
    .select("id", { count: "exact", head: true })
    .eq("is_admin", true);
  if ((count ?? 0) <= 1) {
    return { ok: false, message: "You can't remove the last remaining admin." };
  }

  const { error } = await admin.from("learner").update({ is_admin: false }).eq("id", t.id);
  if (error) return { ok: false, message: `Couldn't revoke admin: ${error.message}` };

  await logAdmin(gate.ctx.learnerId, "revoke_admin", {
    targetType: "learner",
    targetId: t.id,
    detail: { email: t.email },
  });
  return { ok: true, message: `Revoked admin from ${t.email ?? "that learner"}.` };
}

// ============================ Step 2 — intervention ==========================
// All call the SECURITY DEFINER admin functions UNDER THE ADMIN'S SESSION (so the
// SQL gate's auth.uid()/is_admin check runs), on top of the TS requireAdminAction
// gate. Email/calendar side-effects are best-effort after commit. Each logs an
// admin_audit_log row with the reason.

// PART B — cancel a session (reuses the same atomic cancellation as users).
export async function adminCancelSession(sessionId: string, reason: string): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };
  if (!reason.trim()) return { ok: false, message: "Please provide a reason." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_cancel_session", {
    p_session_id: sessionId,
    p_reason: reason.trim(),
  });
  if (error) return { ok: false, message: error.message };
  const r = data as { ok: boolean; reason?: string };
  if (!r.ok) return { ok: false, message: msgFor(r.reason) };

  await syncCancelForSession(sessionId);
  try {
    await notifyAdminSessionCancelled(sessionId, reason.trim());
  } catch (e) {
    console.error("[email] notify(admin_cancel) failed:", e);
  }
  await logAdmin(gate.ctx.learnerId, "admin_cancel_session", {
    targetType: "session",
    targetId: sessionId,
    detail: { reason: reason.trim() },
  });
  return { ok: true, message: "Session cancelled; both participants were notified." };
}

// PART C — suspend / unsuspend.
export async function suspendUser(learnerId: string, reason: string): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };
  if (!reason.trim()) return { ok: false, message: "Please provide a reason." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("suspend_user", {
    p_target: learnerId,
    p_reason: reason.trim(),
  });
  if (error) return { ok: false, message: error.message };
  const r = data as { ok: boolean; reason?: string; cancelled_sessions?: string[] };
  if (!r.ok) return { ok: false, message: msgFor(r.reason) };

  for (const sid of r.cancelled_sessions ?? []) {
    await syncCancelForSession(sid);
    try {
      await notifyAdminSessionCancelled(sid, "A participant's account was suspended.");
    } catch (e) {
      console.error("[email] notify(suspend-cancel) failed:", e);
    }
  }
  await logAdmin(gate.ctx.learnerId, "suspend_user", {
    targetType: "learner",
    targetId: learnerId,
    detail: { reason: reason.trim(), cancelled: (r.cancelled_sessions ?? []).length },
  });
  return { ok: true, message: "Learner suspended." };
}

export async function unsuspendUser(learnerId: string): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("unsuspend_user", { p_target: learnerId });
  if (error) return { ok: false, message: error.message };
  const r = data as { ok: boolean; reason?: string };
  if (!r.ok) return { ok: false, message: msgFor(r.reason) };

  await logAdmin(gate.ctx.learnerId, "unsuspend_user", { targetType: "learner", targetId: learnerId });
  return { ok: true, message: "Learner reinstated." };
}

// PART D — remove (two options; reuse the existing deletion helpers).
async function removeUser(
  rpc: "admin_remove_user_anonymize" | "admin_remove_user_erase",
  action: "remove_user_anonymize" | "remove_user_erase",
  learnerId: string,
  reason: string,
): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };
  if (!reason.trim()) return { ok: false, message: "Please provide a reason." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc(rpc, { p_target: learnerId, p_reason: reason.trim() });
  if (error) return { ok: false, message: error.message };
  const r = data as { ok: boolean; reason?: string; cancelled_sessions?: string[] };
  if (!r.ok) return { ok: false, message: msgFor(r.reason) };
  // "Erase everything" takes their "Send feedback" messages too.
  if (rpc === "admin_remove_user_erase") await eraseFeedbackOf(learnerId);

  for (const sid of r.cancelled_sessions ?? []) {
    await syncCancelForSession(sid);
    try {
      await notifyAdminSessionCancelled(sid, "A participant was removed from the platform.");
    } catch (e) {
      console.error("[email] notify(remove-cancel) failed:", e);
    }
  }
  await logAdmin(gate.ctx.learnerId, action, {
    targetType: "learner",
    targetId: learnerId,
    detail: { reason: reason.trim() },
  });
  return { ok: true, message: "Learner removed." };
}

export async function removeUserAnonymize(learnerId: string, reason: string): Promise<AdminMgmtResult> {
  return removeUser("admin_remove_user_anonymize", "remove_user_anonymize", learnerId, reason);
}
export async function removeUserErase(learnerId: string, reason: string): Promise<AdminMgmtResult> {
  return removeUser("admin_remove_user_erase", "remove_user_erase", learnerId, reason);
}

// PART E — resolve a disputed no-show.
export async function resolveDispute(
  sessionId: string,
  decision: "no_show" | "no_fault",
  noShowLearnerId: string | null,
  reason: string,
): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };
  if (!reason.trim()) return { ok: false, message: "Please provide a reason." };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("resolve_dispute", {
    p_session_id: sessionId,
    p_decision: decision,
    p_no_show: noShowLearnerId,
    p_reason: reason.trim(),
  });
  if (error) return { ok: false, message: error.message };
  const r = data as { ok: boolean; reason?: string };
  if (!r.ok) return { ok: false, message: msgFor(r.reason) };

  await logAdmin(gate.ctx.learnerId, "resolve_dispute", {
    targetType: "session",
    targetId: sessionId,
    detail: { decision, no_show: noShowLearnerId, reason: reason.trim() },
  });
  return { ok: true, message: "Dispute resolved." };
}

// ============================ Pilot partners (0029) ==========================
// Mark / unmark a learner as an IK-picked pilot partner. Matching shows relevant
// pilot partners first (with a badge). Service-role update behind the admin
// gate, audit-logged. Removed or suspended learners can't be marked.
export async function setPilotPartner(learnerId: string, on: boolean): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };

  const admin = createAdminClient();
  const { data: target } = await admin
    .from("learner")
    .select("id, deleted_at, suspended, participation_mode")
    .eq("id", learnerId)
    .maybeSingle();
  const t = target as
    | { id: string; deleted_at: string | null; suspended: boolean | null; participation_mode: string | null }
    | null;
  if (!t) return { ok: false, message: "That learner wasn't found." };
  if (on && (t.deleted_at || t.suspended || t.participation_mode === "none")) {
    return { ok: false, message: "Only active, participating learners can be pilot partners." };
  }

  const { error } = await admin
    .from("learner")
    .update(
      on
        ? { pilot_partner: true, pilot_partner_at: new Date().toISOString(), pilot_partner_by_learner_id: gate.ctx.learnerId }
        : { pilot_partner: false, pilot_partner_at: null, pilot_partner_by_learner_id: null },
    )
    .eq("id", t.id);
  if (error) return { ok: false, message: `Couldn't update: ${error.message}` };

  await logAdmin(gate.ctx.learnerId, on ? "set_pilot_partner" : "unset_pilot_partner", {
    targetType: "learner",
    targetId: t.id,
  });
  return { ok: true, message: on ? "Marked as a pilot partner." : "No longer a pilot partner." };
}

// ============================ Test accounts (0034) ===========================
// Mark / unmark a learner as a staff or test account. Test accounts live in a
// sandbox: they only ever see, and are seen by, other test accounts
// (suggestions, Browse, invitations, raised hands). Service-role update behind
// the admin gate, audit-logged. Refused while the person has a pending
// invitation or an upcoming mock, so nothing is left half-made across the line.
export async function setTestAccount(learnerId: string, on: boolean): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };

  const admin = createAdminClient();
  const { data: target } = await admin.from("learner").select("id").eq("id", learnerId).maybeSingle();
  const t = target as { id: string } | null;
  if (!t) return { ok: false, message: "That learner wasn't found." };

  const [{ count: pendingInvites }, { count: upcoming }] = await Promise.all([
    admin
      .from("invitation")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending")
      .or(`inviter_learner_id.eq.${t.id},invitee_learner_id.eq.${t.id}`),
    admin
      .from("session")
      .select("id", { count: "exact", head: true })
      .eq("status", "scheduled")
      .or(`requester_learner_id.eq.${t.id},partner_learner_id.eq.${t.id}`),
  ]);
  if ((pendingInvites ?? 0) > 0 || (upcoming ?? 0) > 0) {
    return {
      ok: false,
      message: "This person has pending invitations or upcoming mocks. Resolve those first, then switch.",
    };
  }

  const { error } = await admin.from("learner").update({ is_test_account: on }).eq("id", t.id);
  if (error) return { ok: false, message: `Couldn't update: ${error.message}` };

  await logAdmin(gate.ctx.learnerId, on ? "set_test_account" : "unset_test_account", {
    targetType: "learner",
    targetId: t.id,
  });
  return {
    ok: true,
    message: on ? "Marked as a test account. They now only see other test accounts." : "No longer a test account.",
  };
}
