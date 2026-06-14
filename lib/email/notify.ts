// Best-effort notification helpers, fired AFTER a DB action commits. Each looks
// up the recipient (service-role, server-side) and sends one email. They NEVER
// throw — failures are logged so a slow/failed send can't affect the booking.

import { createAdminClient } from "@/lib/supabase/admin";
import { sendEmail } from "./client";
import {
  invitationReceived,
  invitationAccepted,
  sessionCancelled,
  requestUpdated,
} from "./templates";

type Affected = { email: string | null; name: string | null };

// request_updated -> each affected person (notify-only or reconfirm variant).
export async function notifyRequestUpdated(
  affected: Affected[],
  variant: "notify" | "reconfirm",
  requesterName: string,
  topic: string | null,
): Promise<void> {
  const t = requestUpdated({ variant, requesterName, topic, appUrl: getAppUrl() });
  for (const a of affected) {
    if (!a.email) continue;
    try {
      await sendEmail({ to: a.email, subject: t.subject, html: t.html, text: t.text });
    } catch (err) {
      console.error("[email] request_updated failed:", err instanceof Error ? err.message : err);
    }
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
      .select("email")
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

// session_cancelled -> the OTHER participant (not the caller who cancelled).
export async function notifySessionCancelled(
  sessionId: string,
  callerLearnerId: string,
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
    });
    await sendEmail({ to, subject: t.subject, html: t.html, text: t.text });
  } catch (err) {
    console.error("[email] session_cancelled failed:", err instanceof Error ? err.message : err);
  }
}
