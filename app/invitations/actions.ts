"use server";

import { after } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { requireConsent } from "@/lib/consent";
import { displayNameFor } from "@/lib/display-name";
import {
  notifyInvitationReceived,
  notifyInvitationAccepted,
  notifyHandraiseConfirmed,
  notifyHandraiseDeclined,
} from "@/lib/email/notify";
import { syncCreateForSession } from "@/lib/calendar/sync";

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
  const gate = await requireConsent(supabase);
  if (!gate.ok) return { ok: false, reason: gate.reason };
  const { data, error } = await supabase.rpc("create_invitation", {
    p_request_id: requestId,
    p_invitee_learner_id: inviteeLearnerId,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as RpcResult;

  // Best-effort email to the invitee, sent after the response (never
  // blocks/fails the action).
  if (r.ok) {
    // The invitee has not booked yet, so an anonymous inviter stays anonymous.
    const { data: me } = await supabase.from("learner").select("full_name, participation_mode").limit(1);
    const inviterName = displayNameFor({
      realName: (me?.[0]?.full_name as string | null) ?? null,
      participationMode: (me?.[0]?.participation_mode as string | null) ?? null,
      revealed: false,
    });
    after(async () => {
      try {
        await notifyInvitationReceived(inviteeLearnerId, requestId, inviterName);
      } catch (e) {
        console.error("[email] notify(create_invitation) failed:", e);
      }
    });
  }

  return { ok: r.ok, reason: r.reason, invitationId: r.invitation_id };
}

export async function confirmInvitation(
  invitationId: string,
  slotId: string,
  start: string,
): Promise<ActionResult> {
  const supabase = await createClient();
  const gate = await requireConsent(supabase);
  if (!gate.ok) return { ok: false, reason: gate.reason };
  const { data, error } = await supabase.rpc("confirm_invitation", {
    p_invitation_id: invitationId,
    p_slot_id: slotId,
    p_start: start,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as RpcResult;

  // Best-effort calendar event + email (the requester gets the booking notice).
  // Calendar + emails run AFTER the response is sent (Next's after()), so the
  // button returns as soon as the database has committed. Still best-effort.
  if (r.ok && r.session_id) {
    const sessionId = r.session_id;
    after(async () => {
      await syncCreateForSession(sessionId);
      try {
        await notifyInvitationAccepted(sessionId);
      } catch (e) {
        console.error("[email] notify(confirm_invitation) failed:", e);
      }
    });
  }

  return { ok: r.ok, reason: r.reason, sessionId: r.session_id };
}

// Owner confirms a volunteer's hand-raise (books the proposed slot).
export async function confirmHandraise(invitationId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const gate = await requireConsent(supabase);
  if (!gate.ok) return { ok: false, reason: gate.reason };
  const { data, error } = await supabase.rpc("confirm_handraise", {
    p_invitation_id: invitationId,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as RpcResult;
  if (r.ok && r.session_id) {
    const sessionId = r.session_id;
    after(async () => {
      await syncCreateForSession(sessionId);
      try {
        await notifyHandraiseConfirmed(sessionId);
      } catch (e) {
        console.error("[email] notify(confirm_handraise) failed:", e);
      }
    });
  }
  return { ok: r.ok, reason: r.reason, sessionId: r.session_id };
}

// Owner declines a volunteer's hand-raise (NOT final for the volunteer).
export async function declineHandraise(invitationId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const gate = await requireConsent(supabase);
  if (!gate.ok) return { ok: false, reason: gate.reason };
  const { data, error } = await supabase.rpc("decline_handraise", {
    p_invitation_id: invitationId,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as RpcResult;
  if (r.ok) {
    after(async () => {
      try {
        await notifyHandraiseDeclined(invitationId);
      } catch (e) {
        console.error("[email] notify(decline_handraise) failed:", e);
      }
    });
  }
  return { ok: r.ok, reason: r.reason };
}

export async function declineInvitation(invitationId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const gate = await requireConsent(supabase);
  if (!gate.ok) return { ok: false, reason: gate.reason };
  const { data, error } = await supabase.rpc("decline_invitation", {
    p_invitation_id: invitationId,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as RpcResult;
  return { ok: r.ok, reason: r.reason };
}

export async function rescindInvitation(invitationId: string): Promise<ActionResult> {
  const supabase = await createClient();
  const gate = await requireConsent(supabase);
  if (!gate.ok) return { ok: false, reason: gate.reason };
  const { data, error } = await supabase.rpc("rescind_invitation", {
    p_invitation_id: invitationId,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as RpcResult;
  return { ok: r.ok, reason: r.reason, rescindedLate: r.rescinded_late };
}
