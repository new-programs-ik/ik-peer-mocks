"use server";

import { failed } from "@/lib/action-error";
import { after } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { polishFeedback } from "@/lib/agents/feedback";
import { interviewTypeLabel } from "@/app/request/interview-types";
import { cleanScorecard, type HireSignal, type SkillKey } from "@/lib/feedback-rubric";
import { moderateText } from "@/lib/agents/moderation";
import { BLOCKED_MESSAGE } from "@/lib/moderation-message";
import { requireConsent } from "@/lib/consent";
import {
  notifySessionCancelled,
  notifyRescheduleProposed,
  notifyRescheduleConfirmed,
  notifyFeedbackReceived,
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
  const consent = await requireConsent(supabase);
  if (!consent.ok) return { ok: false, reason: consent.reason };

  // A reason is REQUIRED, so a flagged reason is BLOCKED (rephrase) rather than
  // dropped — we don't cancel until the reason passes moderation.
  const callerId = await callerLearnerId(supabase);
  const mod = await moderateText(reason, {
    surface: "cancel_reason",
    relatedId: sessionId,
    authorLearnerId: callerId ?? null,
  });
  if (!mod.allowed) return { ok: false, reason: "blocked", message: BLOCKED_MESSAGE };

  const { data, error } = await supabase.rpc("cancel_session", {
    p_session_id: sessionId,
    p_reason: reason,
  });
  if (error) return failed("cancel_session", error);
  const r = data as {
    ok: boolean;
    reason?: string;
    cancelled_late?: boolean;
    by_owner?: boolean;
    request_open?: boolean;
  };

  // Best-effort: cancel the calendar event + email the OTHER participant.
  // (Runs after the response is sent; callerId was read above.) Since 0028 a
  // request only reopens when the PARTNER cancels, so the owner's email says
  // their request is open again; the partner's email (owner cancelled) doesn't
  // talk about the time being free.
  if (r.ok) {
    const note =
      !r.by_owner && r.request_open
        ? "Your request is open again, so someone else can book that time."
        : null;
    after(async () => {
      await syncCancelForSession(sessionId);
      try {
        if (callerId) await notifySessionCancelled(sessionId, callerId, reason.trim(), { note });
      } catch (e) {
        console.error("[email] notify(cancel_session) failed:", e);
      }
    });
  }

  return { ok: r.ok, reason: r.reason, cancelledLate: r.cancelled_late };
}

export type ReconfirmResult = {
  ok: boolean;
  reason?: string;
  message?: string;
  noteRemoved?: boolean;
};

// Affected person re-picks a slot + 90-min start after the request times changed.
export async function reconfirmSession(
  sessionId: string,
  slotId: string,
  start: string,
): Promise<ReconfirmResult> {
  const supabase = await createClient();
  const consent = await requireConsent(supabase);
  if (!consent.ok) return { ok: false, reason: consent.reason };
  const { data, error } = await supabase.rpc("reconfirm_session", {
    p_session_id: sessionId,
    p_slot_id: slotId,
    p_start: start,
  });
  if (error) return failed("reconfirm_session", error);
  const r = data as { ok: boolean; reason?: string };
  // Reconfirmed to a new time -> create a fresh calendar event (old one was
  // cancelled when the request was edited).
  if (r.ok) after(() => syncCreateForSession(sessionId));
  return { ok: r.ok, reason: r.reason };
}

export async function declineReconfirmation(sessionId: string): Promise<ReconfirmResult> {
  const supabase = await createClient();
  const consent = await requireConsent(supabase);
  if (!consent.ok) return { ok: false, reason: consent.reason };
  const { data, error } = await supabase.rpc("decline_reconfirmation", {
    p_session_id: sessionId,
  });
  if (error) return failed("decline_reconfirmation", error);
  const r = data as { ok: boolean; reason?: string };
  return { ok: r.ok, reason: r.reason };
}

// Retry creating the calendar event for a session (detail page, when the invite
// didn't generate on booking). Idempotent — skips if an event already exists.
// Only a participant may ask, and only for a mock that is still on (the detail
// read returns nothing to anyone else).
// `ready` says whether the invite (with its Meet link) exists now, so the button
// can say "still not ready" instead of showing nothing when Google is slow.
export async function retryCalendar(sessionId: string): Promise<{ ok: boolean; ready?: boolean }> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_session_detail", { p_session_id: sessionId });
  const detail = data as { status?: string } | null;
  if (!detail || detail.status !== "scheduled") return { ok: false };
  await syncCreateForSession(sessionId);
  const { data: after } = await supabase.rpc("get_session_detail", { p_session_id: sessionId });
  return { ok: true, ready: !!(after as { meet_link?: string | null } | null)?.meet_link };
}

// Participant reports how a past session went (happened / no_show / other).
export async function reportSessionOutcome(
  sessionId: string,
  outcome: "happened" | "no_show" | "other",
  note: string,
): Promise<ReconfirmResult> {
  const supabase = await createClient();
  const consent = await requireConsent(supabase);
  if (!consent.ok) return { ok: false, reason: consent.reason };

  // The note is OPTIONAL, so a flagged note is DROPPED (the outcome still
  // applies) rather than blocking the report.
  let safeNote = note;
  let noteRemoved = false;
  if (note && note.trim()) {
    const callerId = await callerLearnerId(supabase);
    const mod = await moderateText(note, {
      surface: "outcome_note",
      relatedId: sessionId,
      authorLearnerId: callerId ?? null,
    });
    if (!mod.allowed) {
      safeNote = "";
      noteRemoved = true;
    }
  }

  const { data, error } = await supabase.rpc("report_session_outcome", {
    p_session_id: sessionId,
    p_outcome: outcome,
    p_note: safeNote,
  });
  if (error) return failed("report_session_outcome", error);
  const r = data as { ok: boolean; reason?: string };
  return { ok: r.ok, reason: r.reason, noteRemoved };
}

export type FeedbackFields = {
  rating: number;
  strengths: string;
  improvements: string;
  advice: string;
  overall: string;
  // Scorecard (lib/feedback-rubric.ts): skill -> 1..5, optional hire signal.
  skillRatings?: Partial<Record<SkillKey, number>>;
  hireSignal?: HireSignal | null;
};

// Leave feedback for the other participant of a completed session. The raw
// feedback is SAVED FIRST (submit_feedback), so a slow/failed AI polish can
// never block or lose it. Polishing + email happen after, best-effort.
export async function submitFeedback(
  sessionId: string,
  fields: FeedbackFields,
): Promise<ReconfirmResult> {
  const supabase = await createClient();
  const consent = await requireConsent(supabase);
  if (!consent.ok) return { ok: false, reason: consent.reason };

  // Scorecard shape check (known skills, whole numbers 1–5, valid hire signal)
  // before anything is saved.
  const scorecard =
    fields.skillRatings !== undefined ? cleanScorecard(fields.skillRatings, fields.hireSignal ?? null) : null;
  if (fields.skillRatings !== undefined && !scorecard) {
    return { ok: false, reason: "invalid_scorecard", message: "Please rate each skill from 1 to 5." };
  }

  // Moderate the written feedback BEFORE saving or polishing — we never store or
  // polish text we'd block. (Combine the four fields into one check.) Blunt,
  // critical interview feedback is allowed; only genuine violations are blocked.
  const combined = [fields.strengths, fields.improvements, fields.advice, fields.overall]
    .filter((s) => s && s.trim())
    .join("\n\n");
  if (combined.trim()) {
    const callerId = await callerLearnerId(supabase);
    const mod = await moderateText(combined, {
      surface: "feedback",
      relatedId: sessionId,
      authorLearnerId: callerId ?? null,
    });
    if (!mod.allowed) return { ok: false, reason: "blocked", message: BLOCKED_MESSAGE };
  }

  const { data, error } = await supabase.rpc("submit_feedback", {
    p_session_id: sessionId,
    p_rating: fields.rating,
    p_strengths: fields.strengths,
    p_improvements: fields.improvements,
    p_advice: fields.advice,
    p_overall: fields.overall,
  });
  if (error) return failed("submit_feedback", error);
  const r = data as {
    ok: boolean;
    reason?: string;
    feedback_id?: string;
    topic?: string | null;
    interview_types?: string[] | null;
  };
  if (!r.ok) return { ok: false, reason: r.reason };

  // Store the scorecard on the just-saved row via the admin client (no write
  // policy on feedback; same pattern as the polish update below).
  if (r.feedback_id && scorecard) {
    const { error: scErr } = await createAdminClient()
      .from("feedback")
      .update({ skill_ratings: scorecard.skill_ratings, hire_signal: scorecard.hire_signal })
      .eq("id", r.feedback_id);
    if (scErr) console.error("[feedback] scorecard store failed:", scErr.message);
  }

  // Best-effort: polish the written feedback, then store the polished version +
  // metadata via the admin client (RLS hides other learners; no write policy).
  // Polish (an AI call) + the email run after the response is sent, so Submit
  // returns as soon as the raw feedback is saved; the raw text shows until the
  // polished version lands a few seconds later.
  const feedbackId = r.feedback_id;
  if (feedbackId) after(async () => {
    try {
      const polish = await polishFeedback(
        {
          strengths: fields.strengths || null,
          improvements: fields.improvements || null,
          advice: fields.advice || null,
          overall: fields.overall || null,
        },
        { topic: r.topic ?? null, interview_types: r.interview_types ? r.interview_types.map(interviewTypeLabel) : null },
      );
      const admin = createAdminClient();
      await admin
        .from("feedback")
        .update({
          polished_text: polish.polished_text,
          polish_status: polish.status,
          ai_model: polish.model,
          ai_prompt_version: polish.prompt_version,
        })
        .eq("id", feedbackId);
    } catch (e) {
      console.error("[feedback] polish/store failed:", e);
    }
    // Best-effort email to the recipient (test-mode aware).
    try {
      await notifyFeedbackReceived(feedbackId);
    } catch (e) {
      console.error("[email] notify(feedback) failed:", e);
    }
  });

  return { ok: true };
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
  const consent = await requireConsent(supabase);
  if (!consent.ok) return { ok: false, reason: consent.reason };
  const { data, error } = await supabase.rpc("propose_reschedule", {
    p_session_id: sessionId,
    p_slot_id: slotId,
    p_start: start,
  });
  if (error) return failed("propose_reschedule", error);
  const r = data as { ok: boolean; reason?: string };
  if (r.ok) {
    const me = await callerLearnerId(supabase);
    after(async () => {
      try {
        if (me) await notifyRescheduleProposed(sessionId, me);
      } catch (e) {
        console.error("[email] notify(propose_reschedule) failed:", e);
      }
    });
  }
  return { ok: r.ok, reason: r.reason };
}

// The OTHER participant confirms the proposed time -> session moves; calendar +
// email updated.
export async function confirmReschedule(sessionId: string): Promise<ReconfirmResult> {
  const supabase = await createClient();
  const consent = await requireConsent(supabase);
  if (!consent.ok) return { ok: false, reason: consent.reason };
  const { data, error } = await supabase.rpc("confirm_reschedule", {
    p_session_id: sessionId,
  });
  if (error) return failed("confirm_reschedule", error);
  const r = data as { ok: boolean; reason?: string };
  if (r.ok) {
    const me = await callerLearnerId(supabase);
    after(async () => {
      await syncUpdateForSession(sessionId);
      try {
        if (me) await notifyRescheduleConfirmed(sessionId, me);
      } catch (e) {
        console.error("[email] notify(confirm_reschedule) failed:", e);
      }
    });
  }
  return { ok: r.ok, reason: r.reason };
}

export async function rejectReschedule(sessionId: string): Promise<ReconfirmResult> {
  const supabase = await createClient();
  const consent = await requireConsent(supabase);
  if (!consent.ok) return { ok: false, reason: consent.reason };
  const { data, error } = await supabase.rpc("reject_reschedule", {
    p_session_id: sessionId,
  });
  if (error) return failed("reject_reschedule", error);
  const r = data as { ok: boolean; reason?: string };
  return { ok: r.ok, reason: r.reason };
}

export type PartnerReviewResult = { ok: boolean; reason?: string };

// Private "was this partner useful?" answer after a completed mock (0029). Runs
// under the user's session (submit_partner_review checks participant + status).
// Reasons are fixed codes (no free text), so nothing needs moderating.
export async function submitPartnerReview(
  sessionId: string,
  useful: boolean,
  reasons: string[],
  dontMatchAgain: boolean,
): Promise<PartnerReviewResult> {
  const supabase = await createClient();
  const consent = await requireConsent(supabase);
  if (!consent.ok) return { ok: false, reason: consent.reason };
  const { data, error } = await supabase.rpc("submit_partner_review", {
    p_session_id: sessionId,
    p_useful: useful,
    p_reasons: reasons,
    p_dont_match_again: dontMatchAgain,
  });
  if (error) return { ok: false, reason: "error" };
  const r = data as { ok: boolean; reason?: string };
  return { ok: r.ok, reason: r.reason };
}
