"use server";

import { failed } from "@/lib/action-error";
import { after } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { requireConsent } from "@/lib/consent";
import { notifyHandraiseReceived } from "@/lib/email/notify";

export type RaiseResult = {
  ok: boolean;
  reason?: string;
  message?: string;
  invitationId?: string;
};

// Volunteer raises a hand on someone else's open request, proposing one slot.
export async function raiseHand(
  requestId: string,
  slotId: string,
  start: string,
): Promise<RaiseResult> {
  const supabase = await createClient();
  const gate = await requireConsent(supabase);
  if (!gate.ok) return { ok: false, reason: gate.reason };
  const { data, error } = await supabase.rpc("raise_hand", {
    p_request_id: requestId,
    p_slot_id: slotId,
    p_start: start,
  });
  if (error) return failed("raise_hand", error);
  const r = data as { ok: boolean; reason?: string; invitation_id?: string };

  // Email the request owner after the response is sent (best-effort).
  if (r.ok && r.invitation_id) {
    const invitationId = r.invitation_id;
    after(async () => {
      try {
        await notifyHandraiseReceived(invitationId);
      } catch (e) {
        console.error("[email] notify(raise_hand) failed:", e);
      }
    });
  }
  return { ok: r.ok, reason: r.reason, invitationId: r.invitation_id };
}
