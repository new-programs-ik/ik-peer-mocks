"use server";

import { createClient } from "@/utils/supabase/server";
import { notifySessionCancelled } from "@/lib/email/notify";

export type CancelResult = {
  ok: boolean;
  reason?: string;
  message?: string;
  cancelledLate?: boolean;
};

// Runs under the USER's session client (cancel_session relies on auth.uid()).
export async function cancelSession(
  sessionId: string,
  reason: string,
): Promise<CancelResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("cancel_session", {
    p_session_id: sessionId,
    p_reason: reason,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as { ok: boolean; reason?: string; cancelled_late?: boolean };

  // Best-effort email to the OTHER participant (never blocks/fails the action).
  if (r.ok) {
    try {
      const { data: me } = await supabase.from("learner").select("id").limit(1);
      const callerId = me?.[0]?.id as string | undefined;
      if (callerId) await notifySessionCancelled(sessionId, callerId, reason.trim());
    } catch (e) {
      console.error("[email] notify(cancel_session) failed:", e);
    }
  }

  return { ok: r.ok, reason: r.reason, cancelledLate: r.cancelled_late };
}
