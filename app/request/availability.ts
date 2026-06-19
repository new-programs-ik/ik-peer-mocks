// Shared availability helpers used by the create and edit request forms.

export const MIN_WINDOWS = 1; // at least one availability window is required
export const MAX_WINDOWS = 5;
export const MIN_MINUTES = 90; // an availability window must fit a 90-min session
export const SESSION_MINUTES = 90; // a booked session is a fixed 90 minutes
export const DAYS_AHEAD = 14;
export const EDIT_MIN_HOURS_AHEAD = 24;

export const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
// Time pickers snap to 15-minute increments — minutes are quarter-hours only.
export const MINUTES = ["00", "15", "30", "45"];
const QUARTER_MINUTES = new Set(MINUTES);

export type Window = {
  date: string; // YYYY-MM-DD
  startH: string;
  startM: string;
  endH: string;
  endM: string;
};

export const emptyWindow = (): Window => ({ date: "", startH: "", startM: "", endH: "", endM: "" });

// Offset (ms) of an IANA zone at a given instant.
function zoneOffsetMs(instant: number, timeZone: string): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map: Record<string, string> = {};
  for (const p of dtf.formatToParts(new Date(instant))) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const hour = Number(map.hour) % 24;
  const asUTC = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    hour,
    Number(map.minute),
    Number(map.second),
  );
  return asUTC - instant;
}

// "2026-06-20" + "14:00" interpreted in `timeZone` -> a real UTC instant (ms).
export function wallTimeToUtcMs(date: string, time: string, timeZone: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const off1 = zoneOffsetMs(guess, timeZone);
  let utc = guess - off1;
  const off2 = zoneOffsetMs(utc, timeZone);
  if (off2 !== off1) utc = guess - off2;
  return utc;
}

export function toYMD(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

export function dateLabel(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

// Break a UTC instant into wall-clock date/hour/minute strings in `tz`.
function wallParts(iso: string, tz: string): { date: string; h: string; m: string } {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const map: Record<string, string> = {};
  for (const p of dtf.formatToParts(new Date(iso))) {
    if (p.type !== "literal") map[p.type] = p.value;
  }
  const h = map.hour === "24" ? "00" : map.hour;
  return { date: `${map.year}-${map.month}-${map.day}`, h, m: map.minute };
}

// Stored UTC slot -> an editable Window in the learner's timezone.
export function slotToWindow(startIso: string, endIso: string, tz: string): Window {
  const s = wallParts(startIso, tz);
  const e = wallParts(endIso, tz);
  return { date: s.date, startH: s.h, startM: s.m, endH: e.h, endM: e.m };
}

// The UTC ISO end of a 90-min session starting at startIso.
export function sessionEndIso(startIso: string): string {
  return new Date(new Date(startIso).getTime() + SESSION_MINUTES * 60 * 1000).toISOString();
}

// Valid 90-min start times within a window (15-min steps, future only), as
// { value: UTC ISO, label: local time } for a start-time dropdown.
export function validStarts(
  windowStartIso: string,
  windowEndIso: string,
  tz: string,
): { value: string; label: string }[] {
  const ws = new Date(windowStartIso).getTime();
  const we = new Date(windowEndIso).getTime();
  const step = 15 * 60 * 1000;
  const dur = SESSION_MINUTES * 60 * 1000;
  const now = Date.now();
  // Snap the first start up to a 15-minute boundary (00/15/30/45 wall-clock —
  // all IANA offsets are multiples of 15 min, so UTC-ms alignment matches).
  const first = Math.ceil(ws / step) * step;
  const out: { value: string; label: string }[] = [];
  for (let t = first; t + dur <= we; t += step) {
    if (t <= now) continue;
    out.push({
      value: new Date(t).toISOString(),
      label: new Date(t).toLocaleString("en-US", {
        timeZone: tz,
        weekday: "short",
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      }),
    });
  }
  return out;
}

// Human-friendly "Mon, Jun 22, 2:00 PM – 3:30 PM" in `tz`.
export function formatRange(startIso: string, endIso: string, tz: string): string {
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
  return `${start} – ${end}`;
}

// Validate + convert windows to UTC slot ISO strings. Returns per-index errors.
export function windowsToSlots(
  windows: Window[],
  tz: string,
  opts?: { minStartMs?: number; tooSoonMsg?: string },
): { slots: { start: string; end: string }[]; errors: Record<number, string> } {
  const minStartMs = opts?.minStartMs ?? 0;
  const tooSoonMsg = opts?.tooSoonMsg ?? "This time is too soon.";
  const errors: Record<number, string> = {};
  const slots: { start: string; end: string }[] = [];

  windows.forEach((w, i) => {
    if (!w.date || !w.startH || !w.startM || !w.endH || !w.endM) {
      errors[i] = "Pick a date, a start time, and an end time.";
      return;
    }
    // Backstop: the pickers only offer quarter-hours; reject anything else.
    if (!QUARTER_MINUTES.has(w.startM) || !QUARTER_MINUTES.has(w.endM)) {
      errors[i] = "Times must be on a 15-minute mark (00, 15, 30, or 45).";
      return;
    }
    const startMs = wallTimeToUtcMs(w.date, `${w.startH}:${w.startM}`, tz);
    const endMs = wallTimeToUtcMs(w.date, `${w.endH}:${w.endM}`, tz);
    if (endMs <= startMs) {
      errors[i] = "End time must be after start time.";
      return;
    }
    if (endMs - startMs < MIN_MINUTES * 60 * 1000) {
      errors[i] = `Window must be at least ${MIN_MINUTES} minutes.`;
      return;
    }
    if (startMs < minStartMs) {
      errors[i] = tooSoonMsg;
      return;
    }
    slots.push({ start: new Date(startMs).toISOString(), end: new Date(endMs).toISOString() });
  });

  return { slots, errors };
}
