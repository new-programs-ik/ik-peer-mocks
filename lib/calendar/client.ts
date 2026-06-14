// Reusable, SERVER-ONLY Google Calendar client. Reuses the Mail project's OAuth
// credentials (GMAIL_CLIENT_ID/SECRET/REFRESH_TOKEN) — the refresh token must be
// authorized for the Calendar scope. Raw REST via fetch (no SDK).
//
// CALENDAR_TEST_MODE:
//   "redirect" -> attendees replaced with EMAIL_REDIRECT_TO only
//   "skip"     -> don't call the API at all (just log)
//   unset/""   -> invite the real participants (production)
//
// Every helper catches all errors and returns a result WITHOUT throwing.

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const TIMEOUT_MS = 8000;

export type EventResult = { ok: boolean; eventId?: string; meetLink?: string; skipped?: boolean };

function mode(): string {
  return process.env.CALENDAR_TEST_MODE?.trim() ?? "";
}

function hasCreds(): boolean {
  return !!(
    process.env.GMAIL_CLIENT_ID &&
    process.env.GMAIL_CLIENT_SECRET &&
    process.env.GMAIL_REFRESH_TOKEN
  );
}

function resolveAttendees(emails: string[]): { email: string }[] {
  if (mode() === "redirect") {
    const r = process.env.EMAIL_REDIRECT_TO?.trim();
    return r ? [{ email: r }] : [];
  }
  return emails.filter(Boolean).map((email) => ({ email }));
}

async function getAccessToken(): Promise<string> {
  const body = new URLSearchParams({
    client_id: process.env.GMAIL_CLIENT_ID ?? "",
    client_secret: process.env.GMAIL_CLIENT_SECRET ?? "",
    refresh_token: process.env.GMAIL_REFRESH_TOKEN ?? "",
    grant_type: "refresh_token",
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`token ${res.status}: ${await res.text()}`);
    const json = (await res.json()) as { access_token?: string };
    if (!json.access_token) throw new Error("no access_token");
    return json.access_token;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function createEvent({
  summary,
  description,
  startUtc,
  endUtc,
  attendeeEmails,
  createMeetLink = true,
}: {
  summary: string;
  description: string;
  startUtc: string;
  endUtc: string;
  attendeeEmails: string[];
  createMeetLink?: boolean;
}): Promise<EventResult> {
  try {
    if (mode() === "skip") {
      console.log(`[calendar] skip mode — would create "${summary}" ${startUtc}–${endUtc}`);
      return { ok: false, skipped: true };
    }
    if (!hasCreds()) {
      console.error("[calendar] missing Google creds; skipping createEvent");
      return { ok: false };
    }
    const token = await getAccessToken();
    const body: Record<string, unknown> = {
      summary,
      description,
      start: { dateTime: startUtc, timeZone: "UTC" },
      end: { dateTime: endUtc, timeZone: "UTC" },
      attendees: resolveAttendees(attendeeEmails),
    };
    if (createMeetLink) {
      body.conferenceData = {
        createRequest: {
          requestId: `ikpm-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          conferenceSolutionKey: { type: "hangoutsMeet" },
        },
      };
    }
    const url = `${EVENTS_URL}?sendUpdates=all${createMeetLink ? "&conferenceDataVersion=1" : ""}`;
    const res = await fetchWithTimeout(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`create ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as {
      id?: string;
      hangoutLink?: string;
      conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
    };
    const meetLink =
      data.hangoutLink ??
      data.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video")?.uri;
    console.log(`[calendar] created event ${data.id} ("${summary}")`);
    return { ok: true, eventId: data.id, meetLink };
  } catch (err) {
    console.error("[calendar] createEvent failed:", err instanceof Error ? err.message : err);
    return { ok: false };
  }
}

export async function updateEvent(
  eventId: string,
  fields: { startUtc?: string; endUtc?: string; summary?: string; description?: string },
): Promise<EventResult> {
  try {
    if (mode() === "skip") {
      console.log(`[calendar] skip mode — would update ${eventId}`);
      return { ok: false, skipped: true };
    }
    if (!hasCreds()) return { ok: false };
    const token = await getAccessToken();
    const body: Record<string, unknown> = {};
    if (fields.startUtc) body.start = { dateTime: fields.startUtc, timeZone: "UTC" };
    if (fields.endUtc) body.end = { dateTime: fields.endUtc, timeZone: "UTC" };
    if (fields.summary) body.summary = fields.summary;
    if (fields.description) body.description = fields.description;
    const res = await fetchWithTimeout(`${EVENTS_URL}/${eventId}?sendUpdates=all`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`update ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as { id?: string; hangoutLink?: string };
    return { ok: true, eventId: data.id, meetLink: data.hangoutLink };
  } catch (err) {
    console.error("[calendar] updateEvent failed:", err instanceof Error ? err.message : err);
    return { ok: false };
  }
}

export async function cancelEvent(eventId: string): Promise<{ ok: boolean }> {
  try {
    if (mode() === "skip") {
      console.log(`[calendar] skip mode — would cancel ${eventId}`);
      return { ok: false };
    }
    if (!hasCreds()) return { ok: false };
    const token = await getAccessToken();
    const res = await fetchWithTimeout(`${EVENTS_URL}/${eventId}?sendUpdates=all`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    // 404/410 = already gone; treat as success.
    if (!res.ok && res.status !== 404 && res.status !== 410) {
      throw new Error(`cancel ${res.status}: ${await res.text()}`);
    }
    console.log(`[calendar] cancelled event ${eventId}`);
    return { ok: true };
  } catch (err) {
    console.error("[calendar] cancelEvent failed:", err instanceof Error ? err.message : err);
    return { ok: false };
  }
}
