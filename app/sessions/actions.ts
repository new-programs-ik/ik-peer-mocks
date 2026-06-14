"use server";

import { createClient } from "@/utils/supabase/server";
import {
  notifySessionCancelled,
  notifyRescheduleProposed,
  notifyRescheduleConfirmed,
} from "@/lib/email/notify";
import {
  syncCreateForSession,
  syncCancelForSession,
  syncUpdateForSession,
} from "@/lib/calendar/sync";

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

  // Best-effort: cancel the calendar event + email the OTHER participant.
  if (r.ok) {
    await syncCancelForSession(sessionId);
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

export type ReconfirmResult = { ok: boolean; reason?: string; message?: string };

// Affected person re-picks a slot + 90-min start after the request times changed.
export async function reconfirmSession(
  sessionId: string,
  slotId: string,
  start: string,
): Promise<ReconfirmResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reconfirm_session", {
    p_session_id: sessionId,
    p_slot_id: slotId,
    p_start: start,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as { ok: boolean; reason?: string };
  // Reconfirmed to a new time -> create a fresh calendar event (old one was
  // cancelled when the request was edited).
  if (r.ok) await syncCreateForSession(sessionId);
  return { ok: r.ok, reason: r.reason };
}

export async function declineReconfirmation(sessionId: string): Promise<ReconfirmResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("decline_reconfirmation", {
    p_session_id: sessionId,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as { ok: boolean; reason?: string };
  return { ok: r.ok, reason: r.reason };
}

// Retry creating the calendar event for a session (detail page, when the invite
// didn't generate on booking). Idempotent — skips if an event already exists.
export async function retryCalendar(sessionId: string): Promise<{ ok: boolean }> {
  await syncCreateForSession(sessionId);
  return { ok: true };
}

// Participant reports how a past session went (happened / no_show / other).
export async function reportSessionOutcome(
  sessionId: string,
  outcome: "happened" | "no_show" | "other",
  note: string,
): Promise<ReconfirmResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("report_session_outcome", {
    p_session_id: sessionId,
    p_outcome: outcome,
    p_note: note,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as { ok: boolean; reason?: string };
  return { ok: r.ok, reason: r.reason };
}

async function callerLearnerId(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<string | undefined> {
  const { data } = await supabase.from("learner").select("id").limit(1);
  return data?.[0]?.id as string | undefined;
}

// Propose a new 90-min time for a booked session (session stays put until the
// other participant confirms).
export async function proposeReschedule(
  sessionId: string,
  slotId: string,
  start: string,
): Promise<ReconfirmResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("propose_reschedule", {
    p_session_id: sessionId,
    p_slot_id: slotId,
    p_start: start,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as { ok: boolean; reason?: string };
  if (r.ok) {
    try {
      const me = await callerLearnerId(supabase);
      if (me) await notifyRescheduleProposed(sessionId, me);
    } catch (e) {
      console.error("[email] notify(propose_reschedule) failed:", e);
    }
  }
  return { ok: r.ok, reason: r.reason };
}

// The OTHER participant confirms the proposed time -> session moves; calendar +
// email updated.
export async function confirmReschedule(sessionId: string): Promise<ReconfirmResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("confirm_reschedule", {
    p_session_id: sessionId,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as { ok: boolean; reason?: string };
  if (r.ok) {
    await syncUpdateForSession(sessionId);
    try {
      const me = await callerLearnerId(supabase);
      if (me) await notifyRescheduleConfirmed(sessionId, me);
    } catch (e) {
      console.error("[email] notify(confirm_reschedule) failed:", e);
    }
  }
  return { ok: r.ok, reason: r.reason };
}

export async function rejectReschedule(sessionId: string): Promise<ReconfirmResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("reject_reschedule", {
    p_session_id: sessionId,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as { ok: boolean; reason?: string };
  return { ok: r.ok, reason: r.reason };
}
