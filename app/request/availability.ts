// Shared availability helpers used by the create and edit request forms.

export const MIN_WINDOWS = 1; // at least one availability window is required
export const MAX_WINDOWS = 5;
export const MIN_MINUTES = 90; // an availability window must fit a 90-min session
export const SESSION_MINUTES = 90; // a booked session is a fixed 90 minutes
// Free times can be offered for today and the next 7 days: a request lives 7
// days (lib/request-life.ts).
export const DAYS_AHEAD = 7;
export const EDIT_MIN_HOURS_AHEAD = 24;

// Stored times sit on a quarter-hour (00, 15, 30 or 45).
const QUARTER_MINUTES = new Set(["00", "15", "30", "45"]);

// Booking offers a start every 30 minutes; a window shows this many before
// "More times".
export const START_STEP_MINUTES = 30;
export const MAX_VISIBLE_STARTS = 8;

export type Window = {
  date: string; // YYYY-MM-DD
  startH: string;
  startM: string;
  endH: string;
  endM: string;
};

const pad2 = (n: number) => String(n).padStart(2, "0");
const minutesOf = (h: string, m: string) => Number(h) * 60 + Number(m);
// Some runtimes put a narrow no-break space before AM/PM. Use a plain space so
// a label is identical on the server and in the browser.
const plainSpaces = (s: string) => s.replace(/[\u202f\u00a0]/g, " ");

// --- Posting a request: day parts and "other time" ---------------------------
// A free time is picked as a day plus a part of the day, or a start hour plus a
// length. endH 24 means midnight.
export type DayPart = { key: string; label: string; startH: number; endH: number };
export const DAY_PARTS: DayPart[] = [
  { key: "morning", label: "Morning", startH: 8, endH: 12 },
  { key: "afternoon", label: "Afternoon", startH: 12, endH: 17 },
  { key: "evening", label: "Evening", startH: 17, endH: 21 },
  { key: "night", label: "Night", startH: 21, endH: 24 },
];
export const CUSTOM_START_HOURS = Array.from({ length: 17 }, (_, i) => i + 6); // 6 AM to 10 PM
export const CUSTOM_LENGTHS = [
  { minutes: 90, label: "1.5 hours" },
  { minutes: 120, label: "2 hours" },
  { minutes: 180, label: "3 hours" },
  { minutes: 240, label: "4 hours" },
];

// A free time that starts on the hour and lasts lengthMinutes. It may run past
// midnight: the end is then a clock time at or before the start.
export function makeWindow(date: string, startHour: number, lengthMinutes: number): Window {
  const end = startHour * 60 + lengthMinutes;
  return {
    date,
    startH: pad2(startHour),
    startM: "00",
    endH: pad2(Math.floor(end / 60) % 24),
    endM: pad2(end % 60),
  };
}

// True when the end is at or before the start, which means "the next day"
// (9 PM - 12 AM, 10 PM - 1 AM).
export function endsNextDay(w: Pick<Window, "startH" | "startM" | "endH" | "endM">): boolean {
  return minutesOf(w.endH, w.endM) <= minutesOf(w.startH, w.startM);
}

// 6 -> "6 AM", 12 -> "12 PM", 22 -> "10 PM".
export function hourLabel(hour: number): string {
  const h = hour % 24;
  return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}`;
}

function clock(h: string, m: string): { text: string; half: "AM" | "PM" } {
  const hour = Number(h) % 24;
  return { text: `${hour % 12 === 0 ? 12 : hour % 12}:${m}`, half: hour < 12 ? "AM" : "PM" };
}

// "5:00 – 9:00 PM", "8:00 AM – 12:00 PM", "10:00 PM – 1:00 AM (next day)".
export function timeRangeLabel(w: Pick<Window, "startH" | "startM" | "endH" | "endM">): string {
  const s = clock(w.startH, w.startM);
  const e = clock(w.endH, w.endM);
  const nextDay = endsNextDay(w);
  const start = s.half === e.half && !nextDay ? s.text : `${s.text} ${s.half}`;
  const pastMidnight = nextDay && minutesOf(w.endH, w.endM) > 0;
  return `${start} – ${e.text} ${e.half}${pastMidnight ? " (next day)" : ""}`;
}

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

export function dateLabel(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

// "Mon, Dec 14 · 5:00 – 9:00 PM".
export function windowLabel(w: Window): string {
  return `${dateLabel(w.date)} · ${timeRangeLabel(w)}`;
}

// The day after a YYYY-MM-DD date.
function nextYmd(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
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

// Do two written times mean the same moment? The database writes "+00:00" and
// the pickers ".000Z", so compare the instants, never the text. A missing or
// unreadable time is never "the same".
export function sameInstant(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  const x = new Date(a).getTime();
  return Number.isFinite(x) && x === new Date(b).getTime();
}

// --- Booking: the starts someone can tap inside a free window ----------------
// value = UTC ISO; time ("6:30 PM") and day ("Tue, Dec 15") are in `tz`.
export type StartChoice = { value: string; time: string; day: string };

// Every 90-minute start that fits the window and is still in the future, 30
// minutes apart, counted from the window's own start (snapped up to a quarter
// hour; all time-zone offsets are multiples of 15 minutes, so UTC alignment
// matches the wall clock).
export function startChoices(
  windowStartIso: string,
  windowEndIso: string,
  tz: string,
  nowMs: number = Date.now(),
): StartChoice[] {
  const ws = new Date(windowStartIso).getTime();
  const we = new Date(windowEndIso).getTime();
  const quarter = 15 * 60 * 1000;
  const step = START_STEP_MINUTES * 60 * 1000;
  const dur = SESSION_MINUTES * 60 * 1000;
  const first = Math.ceil(ws / quarter) * quarter;
  const out: StartChoice[] = [];
  for (let t = first; t + dur <= we; t += step) {
    if (t <= nowMs) continue;
    const d = new Date(t);
    out.push({
      value: d.toISOString(),
      time: plainSpaces(d.toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" })),
      day: plainSpaces(
        d.toLocaleDateString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric" }),
      ),
    });
  }
  return out;
}

// --- Posting: the days on offer, in the learner's own time zone --------------
export type DayOption = { ymd: string; label: string };
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// Today and the next DAYS_AHEAD days: "Today", "Sat 12", "Sun 13", ...
// With `untilMs` (a request's expiry, when editing it) the list stops at the
// last day on which a free time could still end by then: the earliest one on
// offer starts at CUSTOM_START_HOURS[0] and lasts MIN_MINUTES.
export function dayOptions(tz: string, nowMs: number = Date.now(), untilMs?: number | null): DayOption[] {
  if (untilMs != null && untilMs <= nowMs) return []; // already expired: nothing to offer
  const [y, m, d] = wallParts(new Date(nowMs).toISOString(), tz).date.split("-").map(Number);
  const out: DayOption[] = [];
  for (let i = 0; i <= DAYS_AHEAD; i++) {
    const day = new Date(Date.UTC(y, m - 1, d + i));
    const ymd = day.toISOString().slice(0, 10);
    if (untilMs != null) {
      const earliestEnd =
        wallTimeToUtcMs(ymd, `${pad2(CUSTOM_START_HOURS[0])}:00`, tz) + MIN_MINUTES * 60 * 1000;
      if (earliestEnd > untilMs) break;
    }
    out.push({
      ymd,
      label: i === 0 ? "Today" : `${WEEKDAYS[day.getUTCDay()]} ${day.getUTCDate()}`,
    });
  }
  return out;
}

// True when startHour on that date (in `tz`) is at or before the instant `ms`:
// that part of the day has already started.
export function startsBefore(date: string, startHour: number, tz: string, ms: number): boolean {
  return wallTimeToUtcMs(date, `${pad2(startHour)}:00`, tz) <= ms;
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

// One moment in `tz`: "Mon, Dec 21, 9:00 AM".
export function momentLabel(iso: string, tz: string): string {
  return plainSpaces(
    new Date(iso).toLocaleString("en-US", {
      timeZone: tz,
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }),
  );
}

// A free time as real instants (UTC ms). An end at or before the start means
// the next day (10 PM - 1 AM).
function windowSpanMs(w: Window, tz: string): { startMs: number; endMs: number } {
  const startMs = wallTimeToUtcMs(w.date, `${w.startH}:${w.startM}`, tz);
  const endDate = endsNextDay(w) ? nextYmd(w.date) : w.date;
  return { startMs, endMs: wallTimeToUtcMs(endDate, `${w.endH}:${w.endM}`, tz) };
}

// Does `w` overlap any free time already chosen? One that only touches (starts
// exactly when another ends) does not count.
export function overlapsAny(existing: Window[], w: Window, tz: string): boolean {
  const a = windowSpanMs(w, tz);
  return existing.some((x) => {
    const b = windowSpanMs(x, tz);
    return a.startMs < b.endMs && b.startMs < a.endMs;
  });
}

// Would this free time end after the instant `ms`? Used to keep times added
// to a request inside the request's life.
export function endsAfter(w: Window, tz: string, ms: number): boolean {
  return windowSpanMs(w, tz).endMs > ms;
}

// Editing a request: stored free times that are still ahead, and those that
// have already started (a time starting this very moment has started). The
// started ones can no longer be changed, so the form leaves them out.
export function splitByStarted<T extends { start_time: string }>(
  slots: T[],
  nowMs: number,
): { upcoming: T[]; started: T[] } {
  const upcoming: T[] = [];
  const started: T[] = [];
  for (const s of slots) {
    (new Date(s.start_time).getTime() > nowMs ? upcoming : started).push(s);
  }
  return { upcoming, started };
}

const windowKey = (w: Window) => `${w.date}|${w.startH}:${w.startM}|${w.endH}:${w.endM}`;

// Are these the same free times, in any order?
export function sameWindows(a: Window[], b: Window[]): boolean {
  if (a.length !== b.length) return false;
  const x = a.map(windowKey).sort();
  const y = b.map(windowKey).sort();
  return x.every((k, i) => k === y[i]);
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
      errors[i] = "This free time is incomplete. Remove it and add it again.";
      return;
    }
    // Backstop: the pickers only offer quarter-hours; reject anything else.
    if (!QUARTER_MINUTES.has(w.startM) || !QUARTER_MINUTES.has(w.endM)) {
      errors[i] = "Times must be on a quarter hour. Remove this one and add it again.";
      return;
    }
    const { startMs, endMs } = windowSpanMs(w, tz);
    if (endMs - startMs < MIN_MINUTES * 60 * 1000) {
      errors[i] = `A free time must be at least ${MIN_MINUTES} minutes long.`;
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
