// Best-effort notification helpers, fired AFTER a DB action commits. Each looks
// up the recipient (service-role, server-side) and sends one email. They NEVER
// throw — failures are logged so a slow/failed send can't affect the booking.

import { createAdminClient } from "@/lib/supabase/admin";
import { displayNameFor } from "@/lib/display-name";
import { sendEmail } from "./client";
import {
  invitationReceived,
  invitationAccepted,
  sessionCancelled,
  requestUpdated,
  handraiseReceived,
  handraiseDeclined,
  rescheduleProposed,
  rescheduleConfirmed,
  feedbackReceived,
} from "./templates";

// A mock session is always 90 minutes.
const SESSION_MINUTES = 90;

// Who a request edit affects, as the database returns it: learner ids only,
// never emails (0033). "booked" = they already had a session with the requester.
export type AffectedPerson = { id: string; booked: boolean };

// request_updated -> each affected person (notify-only or reconfirm variant).
// Emails are looked up here, on the server. Someone who only had a pending
// invitation has not booked yet, so an anonymous requester stays anonymous.
export async function notifyRequestUpdated(
  affected: AffectedPerson[],
  variant: "notify" | "reconfirm",
  requester: { name: string | null; participationMode: string | null },
  topic: string | null,
): Promise<void> {
  const people = (affected ?? []).filter((a) => a && typeof a.id === "string");
  if (people.length === 0) return;
  try {
    const admin = createAdminClient();
    const { data } = await admin
      .from("learner")
      .select("id, email")
      .in(
        "id",
        people.map((a) => a.id),
      );
    const emailById = new Map(
      ((data as { id: string; email: string | null }[] | null) ?? []).map((l) => [l.id, l.email]),
    );
    for (const a of people) {
      const to = emailById.get(a.id);
      if (!to) continue;
      const t = requestUpdated({
        variant,
        requesterName: displayNameFor({
          realName: requester.name,
          participationMode: requester.participationMode,
          revealed: a.booked === true,
        }),
        topic,
        appUrl: getAppUrl(),
      });
      await sendEmail({ to, subject: t.subject, html: t.html, text: t.text });
    }
  } catch (err) {
    console.error("[email] request_updated failed:", err instanceof Error ? err.message : err);
  }
}

function getAppUrl(): string {
  return process.env.APP_URL || "https://ik-peer-mocks.vercel.app";
}

function formatWhen(startIso: string, endIso: string, tz: string): string {
  try {
    const start = new Date(startIso).toLocaleString("en-US", {
      timeZone: tz,
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
    const end = new Date(endIso).toLocaleString("en-US", {
      timeZone: tz,
      hour: "numeric",
      minute: "2-digit",
    });
    return `${start} – ${end} (${tz})`;
  } catch {
    return `${startIso} – ${endIso} (UTC)`;
  }
}

// invitation_received -> the invitee.
export async function notifyInvitationReceived(
  inviteeLearnerId: string,
  requestId: string,
  inviterName: string | null,
): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: invitee } = await admin
      .from("learner")
      .select("email, auth_user_id")
      .eq("id", inviteeLearnerId)
      .single();
    const { data: req } = await admin
      .from("request")
      .select("topic")
      .eq("id", requestId)
      .single();
    const to = invitee?.email as string | undefined;
    if (!to) return;
    const t = invitationReceived({
      inviterName: inviterName ?? "A peer",
      topic: (req?.topic as string | null) ?? null,
      appUrl: getAppUrl(),
      // Never signed in: the email explains what IK Peer Mocks is.
      neverJoined: !invitee?.auth_user_id,
    });
    await sendEmail({ to, subject: t.subject, html: t.html, text: t.text });
  } catch (err) {
    console.error("[email] invitation_received failed:", err instanceof Error ? err.message : err);
  }
}

// invitation_accepted -> the requester.
export async function notifyInvitationAccepted(sessionId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: se } = await admin
      .from("session")
      .select("requester_learner_id, partner_learner_id, start_time, end_time, request_id")
      .eq("id", sessionId)
      .single();
    if (!se) return;
    const { data: requester } = await admin
      .from("learner")
      .select("email, timezone")
      .eq("id", se.requester_learner_id)
      .single();
    const { data: partner } = await admin
      .from("learner")
      .select("full_name")
      .eq("id", se.partner_learner_id)
      .single();
    const { data: req } = await admin
      .from("request")
      .select("topic")
      .eq("id", se.request_id)
      .single();
    const to = requester?.email as string | undefined;
    if (!to) return;
    const tz = (requester?.timezone as string | null) || "UTC";
    const t = invitationAccepted({
      partnerName: (partner?.full_name as string | null) ?? "Your peer",
      topic: (req?.topic as string | null) ?? null,
      timeText: formatWhen(se.start_time as string, se.end_time as string, tz),
      appUrl: getAppUrl(),
    });
    await sendEmail({ to, subject: t.subject, html: t.html, text: t.text });
  } catch (err) {
    console.error("[email] invitation_accepted failed:", err instanceof Error ? err.message : err);
  }
}

// handraise_received -> the request OWNER (a volunteer proposed a time).
export async function notifyHandraiseReceived(invitationId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: inv } = await admin
      .from("invitation")
      .select("inviter_learner_id, invitee_learner_id, request_id, proposed_slot_id, proposed_start")
      .eq("id", invitationId)
      .single();
    if (!inv) return;
    const { data: owner } = await admin
      .from("learner")
      .select("email, timezone")
      .eq("id", inv.invitee_learner_id)
      .single();
    const { data: volunteer } = await admin
      .from("learner")
      .select("full_name, participation_mode")
      .eq("id", inv.inviter_learner_id)
      .single();
    const { data: req } = await admin.from("request").select("topic").eq("id", inv.request_id).single();
    const { data: slot } = await admin
      .from("slot")
      .select("start_time, end_time")
      .eq("id", inv.proposed_slot_id)
      .single();
    const to = owner?.email as string | undefined;
    if (!to || !slot) return;
    const tz = (owner?.timezone as string | null) || "UTC";
    // The proposal is the 90 minutes the volunteer chose, not the whole window.
    const chosen = (inv.proposed_start as string | null) ?? null;
    const startIso = chosen ?? (slot.start_time as string);
    const endIso = chosen
      ? new Date(new Date(chosen).getTime() + SESSION_MINUTES * 60_000).toISOString()
      : (slot.end_time as string);
    const t = handraiseReceived({
      // No booking exists yet, so an anonymous volunteer stays anonymous.
      volunteerName: displayNameFor({
        realName: (volunteer?.full_name as string | null) ?? null,
        participationMode: (volunteer?.participation_mode as string | null) ?? null,
        revealed: false,
      }),
      topic: (req?.topic as string | null) ?? null,
      timeText: formatWhen(startIso, endIso, tz),
      appUrl: getAppUrl(),
    });
    await sendEmail({ to, subject: t.subject, html: t.html, text: t.text });
  } catch (err) {
    console.error("[email] handraise_received failed:", err instanceof Error ? err.message : err);
  }
}

// handraise confirmed -> the VOLUNTEER (their session is booked). Reuses the
// invitation_accepted template with the owner's name as the confirmer.
export async function notifyHandraiseConfirmed(sessionId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: se } = await admin
      .from("session")
      .select("requester_learner_id, partner_learner_id, start_time, end_time, request_id")
      .eq("id", sessionId)
      .single();
    if (!se) return;
    const { data: owner } = await admin
      .from("learner")
      .select("full_name")
      .eq("id", se.requester_learner_id)
      .single();
    const { data: volunteer } = await admin
      .from("learner")
      .select("email, timezone")
      .eq("id", se.partner_learner_id)
      .single();
    const { data: req } = await admin.from("request").select("topic").eq("id", se.request_id).single();
    const to = volunteer?.email as string | undefined;
    if (!to) return;
    const tz = (volunteer?.timezone as string | null) || "UTC";
    const t = invitationAccepted({
      partnerName: (owner?.full_name as string | null) ?? "The requester",
      topic: (req?.topic as string | null) ?? null,
      timeText: formatWhen(se.start_time as string, se.end_time as string, tz),
      appUrl: getAppUrl(),
    });
    await sendEmail({ to, subject: t.subject, html: t.html, text: t.text });
  } catch (err) {
    console.error("[email] handraise_confirmed failed:", err instanceof Error ? err.message : err);
  }
}

// handraise declined -> the VOLUNTEER (not booked this time).
export async function notifyHandraiseDeclined(invitationId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: inv } = await admin
      .from("invitation")
      .select("inviter_learner_id, request_id")
      .eq("id", invitationId)
      .single();
    if (!inv) return;
    const { data: volunteer } = await admin
      .from("learner")
      .select("email")
      .eq("id", inv.inviter_learner_id)
      .single();
    const { data: req } = await admin.from("request").select("topic").eq("id", inv.request_id).single();
    const to = volunteer?.email as string | undefined;
    if (!to) return;
    const t = handraiseDeclined({ topic: (req?.topic as string | null) ?? null, appUrl: getAppUrl() });
    await sendEmail({ to, subject: t.subject, html: t.html, text: t.text });
  } catch (err) {
    console.error("[email] handraise_declined failed:", err instanceof Error ? err.message : err);
  }
}

// reschedule proposed -> the OTHER participant (not the proposer).
export async function notifyRescheduleProposed(
  sessionId: string,
  proposerLearnerId: string,
): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: se } = await admin
      .from("session")
      .select("requester_learner_id, partner_learner_id, reschedule_proposed_start, request_id")
      .eq("id", sessionId)
      .single();
    if (!se || !se.reschedule_proposed_start) return;
    const otherId =
      se.requester_learner_id === proposerLearnerId
        ? se.partner_learner_id
        : se.requester_learner_id;
    const { data: other } = await admin
      .from("learner")
      .select("email, timezone")
      .eq("id", otherId)
      .single();
    const { data: proposer } = await admin
      .from("learner")
      .select("full_name")
      .eq("id", proposerLearnerId)
      .single();
    const { data: req } = await admin.from("request").select("topic").eq("id", se.request_id).single();
    const to = other?.email as string | undefined;
    if (!to) return;
    const tz = (other?.timezone as string | null) || "UTC";
    const start = se.reschedule_proposed_start as string;
    const end = new Date(new Date(start).getTime() + 90 * 60 * 1000).toISOString();
    const t = rescheduleProposed({
      proposerName: (proposer?.full_name as string | null) ?? "Your peer",
      topic: (req?.topic as string | null) ?? null,
      timeText: formatWhen(start, end, tz),
      appUrl: getAppUrl(),
      sessionId,
    });
    await sendEmail({ to, subject: t.subject, html: t.html, text: t.text });
  } catch (err) {
    console.error("[email] reschedule_proposed failed:", err instanceof Error ? err.message : err);
  }
}

// reschedule confirmed -> the OTHER participant (the proposer, relative to the
// confirmer) gets a "rescheduled to {new time}" notice.
export async function notifyRescheduleConfirmed(
  sessionId: string,
  confirmerLearnerId: string,
): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: se } = await admin
      .from("session")
      .select("requester_learner_id, partner_learner_id, start_time, end_time, request_id")
      .eq("id", sessionId)
      .single();
    if (!se) return;
    const otherId =
      se.requester_learner_id === confirmerLearnerId
        ? se.partner_learner_id
        : se.requester_learner_id;
    const { data: other } = await admin
      .from("learner")
      .select("email, timezone")
      .eq("id", otherId)
      .single();
    const { data: req } = await admin.from("request").select("topic").eq("id", se.request_id).single();
    const to = other?.email as string | undefined;
    if (!to) return;
    const tz = (other?.timezone as string | null) || "UTC";
    const t = rescheduleConfirmed({
      topic: (req?.topic as string | null) ?? null,
      timeText: formatWhen(se.start_time as string, se.end_time as string, tz),
      appUrl: getAppUrl(),
      sessionId,
    });
    await sendEmail({ to, subject: t.subject, html: t.html, text: t.text });
  } catch (err) {
    console.error("[email] reschedule_confirmed failed:", err instanceof Error ? err.message : err);
  }
}

// Assemble a readable body from the raw written fields (used when the AI polish
// is unavailable, so the email still carries the actual feedback).
function rawFeedbackBody(f: {
  raw_strengths: string | null;
  raw_improvements: string | null;
  raw_advice: string | null;
  raw_overall: string | null;
}): string {
  const parts: string[] = [];
  if (f.raw_strengths) parts.push(`What went well: ${f.raw_strengths}`);
  if (f.raw_improvements) parts.push(`What to work on next: ${f.raw_improvements}`);
  if (f.raw_advice) parts.push(`Advice: ${f.raw_advice}`);
  if (f.raw_overall) parts.push(`Overall: ${f.raw_overall}`);
  return parts.length > 0 ? parts.join("\n\n") : "Your reviewer didn't leave written comments this time.";
}

// feedback_received -> the recipient. Uses the AI-polished text if available,
// otherwise the raw written feedback (never blocks; feedback is never lost).
export async function notifyFeedbackReceived(feedbackId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: fb } = await admin
      .from("feedback")
      .select("session_id, reviewer_learner_id, recipient_learner_id, rating, polished_text, raw_strengths, raw_improvements, raw_advice, raw_overall")
      .eq("id", feedbackId)
      .single();
    if (!fb) return;
    const { data: recipient } = await admin
      .from("learner")
      .select("email")
      .eq("id", fb.recipient_learner_id)
      .single();
    const { data: reviewer } = await admin
      .from("learner")
      .select("full_name")
      .eq("id", fb.reviewer_learner_id)
      .single();
    const { data: se } = await admin
      .from("session")
      .select("request_id")
      .eq("id", fb.session_id)
      .single();
    const { data: req } = se
      ? await admin.from("request").select("topic").eq("id", se.request_id).single()
      : { data: null };
    const to = recipient?.email as string | undefined;
    if (!to) return;
    const body = (fb.polished_text as string | null) || rawFeedbackBody(fb);
    const t = feedbackReceived({
      reviewerName: (reviewer?.full_name as string | null) ?? "Your peer",
      topic: (req?.topic as string | null) ?? null,
      rating: fb.rating as number,
      body,
      appUrl: getAppUrl(),
      sessionId: fb.session_id as string,
    });
    await sendEmail({ to, subject: t.subject, html: t.html, text: t.text });
  } catch (err) {
    console.error("[email] feedback_received failed:", err instanceof Error ? err.message : err);
  }
}

// admin-cancelled session -> BOTH participants (the admin is neither). Reuses the
// session_cancelled template with "An administrator" as the canceller.
export async function notifyAdminSessionCancelled(
  sessionId: string,
  reason: string,
): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: se } = await admin
      .from("session")
      .select("requester_learner_id, partner_learner_id, start_time, end_time, request_id")
      .eq("id", sessionId)
      .single();
    if (!se) return;
    const { data: req } = await admin.from("request").select("topic").eq("id", se.request_id).single();
    const topic = (req?.topic as string | null) ?? null;
    for (const pid of [se.requester_learner_id, se.partner_learner_id]) {
      const { data: who } = await admin.from("learner").select("email, timezone").eq("id", pid).single();
      const to = who?.email as string | undefined;
      if (!to) continue;
      const tz = (who?.timezone as string | null) || "UTC";
      const t = sessionCancelled({
        cancellerName: "An administrator",
        topic,
        timeText: formatWhen(se.start_time as string, se.end_time as string, tz),
        reason,
        appUrl: getAppUrl(),
      });
      await sendEmail({ to, subject: t.subject, html: t.html, text: t.text });
    }
  } catch (err) {
    console.error("[email] admin_session_cancelled failed:", err instanceof Error ? err.message : err);
  }
}

// session_cancelled -> the OTHER participant (not the caller who cancelled).
export async function notifySessionCancelled(
  sessionId: string,
  callerLearnerId: string,
  reason: string,
  opts?: { note?: string | null },
): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: se } = await admin
      .from("session")
      .select("requester_learner_id, partner_learner_id, start_time, end_time, request_id")
      .eq("id", sessionId)
      .single();
    if (!se) return;
    const otherId =
      se.requester_learner_id === callerLearnerId
        ? se.partner_learner_id
        : se.requester_learner_id;
    const { data: other } = await admin
      .from("learner")
      .select("email, timezone")
      .eq("id", otherId)
      .single();
    const { data: canceller } = await admin
      .from("learner")
      .select("full_name")
      .eq("id", callerLearnerId)
      .single();
    const { data: req } = await admin
      .from("request")
      .select("topic")
      .eq("id", se.request_id)
      .single();
    const to = other?.email as string | undefined;
    if (!to) return;
    const tz = (other?.timezone as string | null) || "UTC";
    const t = sessionCancelled({
      cancellerName: (canceller?.full_name as string | null) ?? "Your peer",
      topic: (req?.topic as string | null) ?? null,
      timeText: formatWhen(se.start_time as string, se.end_time as string, tz),
      reason,
      appUrl: getAppUrl(),
      note: opts?.note,
    });
    await sendEmail({ to, subject: t.subject, html: t.html, text: t.text });
  } catch (err) {
    console.error("[email] session_cancelled failed:", err instanceof Error ? err.message : err);
  }
}
