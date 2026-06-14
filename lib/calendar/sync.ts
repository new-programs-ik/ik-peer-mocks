// Best-effort calendar sync, called AFTER a DB action commits. Each function
// catches all errors and never throws. Reads details with the service-role admin
// client and builds a RICH event (participants, topic, role/level/types, focus
// notes, session page link; Meet link is added natively via conferenceData).

import { createAdminClient } from "@/lib/supabase/admin";
import { createEvent, updateEvent, cancelEvent } from "./client";
import { interviewTypeLabel } from "@/app/request/interview-types";

function getAppUrl(): string {
  return process.env.APP_URL || "https://ik-peer-mocks.vercel.app";
}

type EventContent = {
  summary: string;
  description: string;
  startUtc: string;
  endUtc: string;
  attendeeEmails: string[];
};

// Assemble the rich event content for a session (or null if not found).
async function buildEventContent(
  admin: ReturnType<typeof createAdminClient>,
  sessionId: string,
): Promise<{ content: EventContent; calendarEventId: string | null } | null> {
  const { data: se } = await admin
    .from("session")
    .select("requester_learner_id, partner_learner_id, start_time, end_time, request_id, calendar_event_id")
    .eq("id", sessionId)
    .single();
  if (!se) return null;

  const { data: reqL } = await admin
    .from("learner")
    .select("email, full_name")
    .eq("id", se.requester_learner_id)
    .single();
  const { data: parL } = await admin
    .from("learner")
    .select("email, full_name")
    .eq("id", se.partner_learner_id)
    .single();
  const { data: req } = await admin
    .from("request")
    .select("topic, description, role_domain, level, interview_types")
    .eq("id", se.request_id)
    .single();

  const reqName = (reqL?.full_name as string | null) ?? "Requester";
  const parName = (parL?.full_name as string | null) ?? "Partner";
  const types = ((req?.interview_types as string[] | null) ?? []).map(interviewTypeLabel).join(", ");
  const summary = req?.topic
    ? `Mock interview: ${req.topic}`
    : `Mock interview: ${reqName} & ${parName}`;

  const description = [
    `Peer mock interview (90 minutes) via IK Peer Mocks.`,
    ``,
    `Participants: ${reqName} & ${parName}`,
    req?.topic ? `Topic: ${req.topic}` : null,
    req?.role_domain ? `Role/domain: ${req.role_domain}` : null,
    req?.level ? `Level: ${req.level}` : null,
    types ? `Interview types: ${types}` : null,
    req?.description ? `\nFocus notes:\n${req.description}` : null,
    ``,
    `Session page: ${getAppUrl()}/sessions/${sessionId}`,
    `(The Google Meet join link is attached to this event.)`,
  ]
    .filter((l) => l !== null)
    .join("\n");

  return {
    content: {
      summary,
      description,
      startUtc: se.start_time as string,
      endUtc: se.end_time as string,
      attendeeEmails: [reqL?.email, parL?.email].filter(Boolean) as string[],
    },
    calendarEventId: (se.calendar_event_id as string | null) ?? null,
  };
}

// Create an event for a booked session and store event id + Meet link.
// Idempotent: skips if the session already has an event.
export async function syncCreateForSession(sessionId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const built = await buildEventContent(admin, sessionId);
    if (!built || built.calendarEventId) return;
    const r = await createEvent({ ...built.content, createMeetLink: true });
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

// Update an existing event to the session's (new) time/details. If there's no
// event yet, create one.
export async function syncUpdateForSession(sessionId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const built = await buildEventContent(admin, sessionId);
    if (!built) return;
    if (!built.calendarEventId) {
      await syncCreateForSession(sessionId);
      return;
    }
    const r = await updateEvent(built.calendarEventId, {
      startUtc: built.content.startUtc,
      endUtc: built.content.endUtc,
      summary: built.content.summary,
      description: built.content.description,
    });
    if (r.ok && r.meetLink) {
      await admin.from("session").update({ meet_link: r.meetLink }).eq("id", sessionId);
    }
  } catch (err) {
    console.error("[calendar] syncUpdateForSession failed:", err instanceof Error ? err.message : err);
  }
}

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
    console.error("[calendar] syncCancelEventsForRequest failed:", err instanceof Error ? err.message : err);
  }
}
