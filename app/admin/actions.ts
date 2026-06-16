"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminAction } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";

const PROTECTED_EMAIL = "new-programs@interviewkickstart.com";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type AdminMgmtResult = { ok: boolean; message: string };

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
