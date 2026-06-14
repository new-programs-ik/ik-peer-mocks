// Best-effort calendar sync, called AFTER a DB action commits. Each function
// catches all errors and never throws — a calendar failure can't affect the
// booking. Recipient/details are read with the service-role admin client.

import { createAdminClient } from "@/lib/supabase/admin";
import { createEvent, cancelEvent } from "./client";

// Create a Calendar event (with Meet link) for a booked session and store the
// event id + meet link on it. Idempotent: skips if the session already has one.
export async function syncCreateForSession(sessionId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: se } = await admin
      .from("session")
      .select("requester_learner_id, partner_learner_id, start_time, end_time, request_id, calendar_event_id, status")
      .eq("id", sessionId)
      .single();
    if (!se || se.status !== "scheduled" || se.calendar_event_id) return;

    const { data: reqL } = await admin
      .from("learner")
      .select("email")
      .eq("id", se.requester_learner_id)
      .single();
    const { data: parL } = await admin
      .from("learner")
      .select("email")
      .eq("id", se.partner_learner_id)
      .single();
    const { data: req } = await admin
      .from("request")
      .select("topic, description, role_domain, level")
      .eq("id", se.request_id)
      .single();

    const emails = [reqL?.email, parL?.email].filter(Boolean) as string[];
    const summary = req?.topic ? `Mock interview: ${req.topic}` : "IK Peer Mock interview";
    const description = [
      req?.description,
      req?.role_domain ? `Domain: ${req.role_domain}` : null,
      req?.level ? `Level: ${req.level}` : null,
      "Booked via IK Peer Mocks.",
    ]
      .filter(Boolean)
      .join("\n");

    const r = await createEvent({
      summary,
      description,
      startUtc: se.start_time as string,
      endUtc: se.end_time as string,
      attendeeEmails: emails,
      createMeetLink: true,
    });
    if (r.ok && r.eventId) {
      await admin
        .from("session")
        .update({ calendar_event_id: r.eventId, meet_link: r.meetLink ?? null })
        .eq("id", sessionId);
    }
  } catch (err) {
    console.error("[calendar] syncCreateForSession failed:", err instanceof Error ? err.message : err);
  }
}

// Cancel the Calendar event for a session and clear the stored ids.
export async function syncCancelForSession(sessionId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: se } = await admin
      .from("session")
      .select("calendar_event_id")
      .eq("id", sessionId)
      .single();
    if (se?.calendar_event_id) {
      await cancelEvent(se.calendar_event_id as string);
      await admin
        .from("session")
        .update({ calendar_event_id: null, meet_link: null })
        .eq("id", sessionId);
    }
  } catch (err) {
    console.error("[calendar] syncCancelForSession failed:", err instanceof Error ? err.message : err);
  }
}

// Cancel events for sessions of a request that were just revoked to
// 'needs_reconfirmation' (their old time is no longer valid).
export async function syncCancelEventsForRequest(requestId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data: rows } = await admin
      .from("session")
      .select("id, calendar_event_id")
      .eq("request_id", requestId)
      .eq("status", "needs_reconfirmation")
      .not("calendar_event_id", "is", null);
    for (const s of rows ?? []) {
      await cancelEvent(s.calendar_event_id as string);
      await admin
        .from("session")
        .update({ calendar_event_id: null, meet_link: null })
        .eq("id", s.id);
    }
  } catch (err) {
    console.error(
      "[calendar] syncCancelEventsForRequest failed:",
      err instanceof Error ? err.message : err,
    );
  }
}
