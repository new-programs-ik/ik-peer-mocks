"use server";

import { after } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireConsent } from "@/lib/consent";
import { sendEmail } from "@/lib/email/client";
import { cohortInvite } from "@/lib/email/templates";
import { INVITES_PER_DAY, appUrl, buildJoinUrl, isUuid, normalizeJoinCode, parseInviteEmails } from "@/lib/cohorts";
import { getMyCohort } from "@/lib/peer-cohort";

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

export type InviteResult = {
  ok: boolean;
  reason?: string;
  message?: string;
  sent: string[];
  invalid: string[];
  overLimit: string[];
  remaining: number;
};

// Member emails a fixed invite (with their personal join link) to up to
// INVITES_PER_DAY addresses per rolling 24h. Logged in peer_cohort_invite.
// Emails go out after the response (best-effort, test-mode aware).
export async function inviteClassmates(emailsText: string): Promise<InviteResult> {
  const none = { sent: [] as string[], invalid: [] as string[], overLimit: [] as string[], remaining: 0 };
  const supabase = await createClient();
  const gate = await requireConsent(supabase);
  if (!gate.ok) return { ok: false, reason: gate.reason, ...none };

  const mine = await getMyCohort(supabase);
  const cohort = mine?.cohort ?? null;
  if (!mine || !cohort) {
    return { ok: false, reason: "no_cohort", message: "Join a cohort first to invite classmates.", ...none };
  }
  if (!cohort.link_active) {
    return { ok: false, reason: "link_off", message: "Your cohort's join link is turned off, so invites are paused.", ...none };
  }

  const { valid, invalid } = parseInviteEmails(emailsText);
  if (valid.length === 0) {
    return { ok: false, reason: "no_emails", message: "Enter at least one valid email address.", ...none, invalid };
  }

  const admin = createAdminClient();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await admin
    .from("peer_cohort_invite")
    .select("*", { count: "exact", head: true })
    .eq("inviter_learner_id", mine.learnerId)
    .gte("created_at", since);
  const left = Math.max(0, INVITES_PER_DAY - (count ?? 0));
  const toSend = valid.slice(0, left);
  const overLimit = valid.slice(left);
  if (toSend.length === 0) {
    return {
      ok: false,
      reason: "limit",
      message: `You've sent ${INVITES_PER_DAY} invites in the last 24 hours. Try again tomorrow.`,
      sent: [],
      invalid,
      overLimit,
      remaining: 0,
    };
  }

  const { error } = await admin.from("peer_cohort_invite").insert(
    toSend.map((email) => ({ peer_cohort_id: cohort.id, inviter_learner_id: mine.learnerId, email })),
  );
  if (error) return { ok: false, reason: "error", message: "Couldn't send invites. Please try again.", ...none, invalid };

  const { data: me } = await supabase.from("learner").select("full_name, participation_mode").limit(1);
  const row = me?.[0] as { full_name: string | null; participation_mode: string | null } | undefined;
  const inviterName =
    row?.participation_mode === "anonymous" ? "An IK Peer Mocks member" : (row?.full_name ?? "").trim() || "A classmate";
  const joinUrl = buildJoinUrl(appUrl(), cohort.join_code, mine.learnerId);
  const cohortName = cohort.name;
  after(async () => {
    for (const to of toSend) {
      const t = cohortInvite({ inviterName, cohortName, joinUrl });
      await sendEmail({ to, subject: t.subject, html: t.html, text: t.text });
    }
  });

  return { ok: true, sent: toSend, invalid, overLimit, remaining: left - toSend.length };
}
