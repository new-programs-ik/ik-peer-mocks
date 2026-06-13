"use server";

import { createClient } from "@/utils/supabase/server";
import { notifyInvitationReceived, notifyInvitationAccepted } from "@/lib/email/notify";

// All mutations run under the USER's session client (the SECURITY DEFINER
// functions rely on auth.uid()), never the service-role key.

export type ActionResult = {
  ok: boolean;
  reason?: string;
  message?: string;
  invitationId?: string;
  sessionId?: string;
  rescindedLate?: boolean;
};

type RpcResult = {
  ok: boolean;
  reason?: string;
  invitation_id?: string;
  session_id?: string;
  rescinded_late?: boolean;
};

export async function createInvitation(
  requestId: string,
  inviteeLearnerId: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_invitation", {
    p_request_id: requestId,
    p_invitee_learner_id: inviteeLearnerId,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as RpcResult;

  // Best-effort email to the invitee (never blocks/fails the action).
  if (r.ok) {
    try {
      const { data: me } = await supabase.from("learner").select("full_name").limit(1);
      const inviterName = (me?.[0]?.full_name as string | null) ?? null;
      await notifyInvitationReceived(inviteeLearnerId, requestId, inviterName);
    } catch (e) {
      console.error("[email] notify(create_invitation) failed:", e);
    }
  }

  return { ok: r.ok, reason: r.reason, invitationId: r.invitation_id };
}

export async function confirmInvitation(
  invitationId: string,
  slotId: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("confirm_invitation", {
    p_invitation_id: invitationId,
    p_slot_id: slotId,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as RpcResult;

  // Best-effort email to the requester that their session is booked.
  if (r.ok && r.session_id) {
    try {
      await notifyInvitationAccepted(r.session_id);
    } catch (e) {
      console.error("[email] notify(confirm_invitation) failed:", e);
    }
  }

  return { ok: r.ok, reason: r.reason, sessionId: r.session_id };
}

export async function declineInvitation(invitationId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("decline_invitation", {
    p_invitation_id: invitationId,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as RpcResult;
  return { ok: r.ok, reason: r.reason };
}

export async function rescindInvitation(invitationId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("rescind_invitation", {
    p_invitation_id: invitationId,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as RpcResult;
  return { ok: r.ok, reason: r.reason, rescindedLate: r.rescinded_late };
}
