"use server";

import { createClient } from "@/utils/supabase/server";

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
  return { ok: r.ok, reason: r.reason, cancelledLate: r.cancelled_late };
}
