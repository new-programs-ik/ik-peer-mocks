"use server";

import { failed } from "@/lib/action-error";
import { createClient } from "@/utils/supabase/server";
import { CONSENT_VERSION } from "@/lib/consent";
import { notifySessionCancelled } from "@/lib/email/notify";
import { eraseFeedbackOf } from "@/lib/product-feedback-store";

export type ConsentActionResult = { ok: boolean; reason?: string; message?: string };

// Record consent + participation mode (first-login consent AND settings toggle).
// 'named' | 'anonymous' both mean participate; re-consenting clears a prior
// decline/anonymize so a learner can rejoin.
export async function recordConsent(
  mode: "named" | "anonymous",
): Promise<ConsentActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("record_consent", {
    p_mode: mode,
    p_version: CONSENT_VERSION,
  });
  if (error) return failed("record_consent", error);
  const r = data as { ok: boolean; reason?: string };
  return { ok: r.ok, reason: r.reason };
}

export async function dismissLaunchNotice(): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("dismiss_launch_notice");
}

// Shared: after an exit RPC commits, email each partner whose confirmed session
// was cancelled because this person left. Best-effort; never throws.
async function notifyCancelledPartners(r: {
  cancelled_sessions?: string[];
  leaver?: string;
}): Promise<void> {
  const ids = r.cancelled_sessions ?? [];
  const leaver = r.leaver;
  if (!leaver) return;
  for (const sid of ids) {
    try {
      await notifySessionCancelled(sid, leaver, "Your partner left IK Peer Mocks.");
    } catch (e) {
      console.error("[email] notify(leave-cancel) failed:", e);
    }
  }
}

// Anonymize-and-leave: keep a "Former member" skeleton; remove from matching.
export async function deleteAccountAnonymize(): Promise<ConsentActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("delete_account_anonymize");
  if (error) return failed("delete_account_anonymize", error);
  const r = data as { ok: boolean; reason?: string; cancelled_sessions?: string[]; leaver?: string };
  if (r.ok) await notifyCancelledPartners(r);
  return { ok: r.ok, reason: r.reason };
}

// Full-erase: anonymize + delete satellite personal rows + scrub own requests,
// and the "Send feedback" messages they wrote (lib/product-feedback-store.ts).
export async function eraseAccountFull(): Promise<ConsentActionResult> {
  const supabase = await createClient();
  // Read first: the erase unlinks this sign-in from the learner row.
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: rows } = user
    ? await supabase.from("learner").select("id").eq("auth_user_id", user.id).limit(1)
    : { data: null };
  const myId = (rows?.[0] as { id: string } | undefined)?.id ?? null;

  const { data, error } = await supabase.rpc("erase_account_full");
  if (error) return failed("erase_account_full", error);
  const r = data as { ok: boolean; reason?: string; cancelled_sessions?: string[]; leaver?: string };
  if (r.ok) {
    if (myId) await eraseFeedbackOf(myId);
    await notifyCancelledPartners(r);
  }
  return { ok: r.ok, reason: r.reason };
}
