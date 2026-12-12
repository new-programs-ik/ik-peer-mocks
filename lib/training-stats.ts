// Pure helpers behind the Training stats (Home + session page). No I/O, no
// framework imports — safe to use on server or client and to unit-check.

const DAY_MS = 24 * 60 * 60 * 1000;

// Current time. Kept in a helper so components don't call Date.now() directly
// during render (the React purity lint rule).
export function serverClock(): number {
  return Date.now();
}

// Days since 1970-01-01 of the calendar date `ms` falls on in time zone `tz`.
export function localDayNumber(ms: number, tz: string): number {
  let ymd: string;
  try {
    ymd = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(ms));
  } catch {
    ymd = new Date(ms).toISOString().slice(0, 10); // unknown tz → UTC
  }
  const [y, m, d] = ymd.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / DAY_MS);
}

// Monday-based week number (1970-01-01 was a Thursday, so +3 aligns weeks to
// start on Monday).
export function weekIndex(ms: number, tz: string): number {
  return Math.floor((localDayNumber(ms, tz) + 3) / 7);
}

// Completed mocks per week for the last `weeks` weeks, oldest first; the last
// entry is the current week. `endTimes` are ISO end times of completed mocks.
export function weeklyCounts(endTimes: string[], nowMs: number, tz: string, weeks = 7): number[] {
  const thisWeek = weekIndex(nowMs, tz);
  const counts = new Array<number>(weeks).fill(0);
  for (const iso of endTimes) {
    const t = new Date(iso).getTime();
    if (Number.isNaN(t)) continue;
    const ago = thisWeek - weekIndex(t, tz);
    if (ago >= 0 && ago < weeks) counts[weeks - 1 - ago] += 1;
  }
  return counts;
}

// Consecutive weeks (ending this week, or last week if this week has none yet)
// with at least one completed mock.
export function weekStreak(endTimes: string[], nowMs: number, tz: string): number {
  const weeksWithMocks = new Set<number>();
  for (const iso of endTimes) {
    const t = new Date(iso).getTime();
    if (!Number.isNaN(t)) weeksWithMocks.add(weekIndex(t, tz));
  }
  let w = weekIndex(nowMs, tz);
  if (!weeksWithMocks.has(w)) w -= 1; // this week isn't over — the streak is still alive
  let streak = 0;
  while (weeksWithMocks.has(w)) {
    streak += 1;
    w -= 1;
  }
  return streak;
}

// Mean rounded to one decimal, or null when there's nothing to average.
export function average(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const sum = nums.reduce((a, b) => a + b, 0);
  return Math.round((sum / nums.length) * 10) / 10;
}

export type CountdownParts = { big: string; label: string; live: boolean };

// What the countdown shows for a session starting at startMs (ending at endMs).
export function countdownParts(startMs: number, endMs: number | null, nowMs: number): CountdownParts {
  const diff = startMs - nowMs;
  if (diff <= 0) {
    if (endMs !== null && nowMs < endMs) return { big: "Live", label: "in progress now", live: true };
    return { big: "Done", label: "session ended", live: false };
  }
  const minutes = Math.ceil(diff / 60000);
  if (minutes < 60) return { big: String(minutes), label: minutes === 1 ? "minute to go" : "minutes to go", live: false };
  if (minutes < 48 * 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return { big: `${h}:${String(m).padStart(2, "0")}`, label: "hours to go", live: false };
  }
  const days = Math.floor(minutes / (24 * 60));
  return { big: String(days), label: "days to go", live: false };
}

// Where a booked mock is in time. From its end time on it has ended, even while
// the database still says "scheduled" (the job that marks mocks completed runs
// every 15 minutes).
export type MockPhase = "upcoming" | "live" | "ended";
export function mockPhase(startMs: number, endMs: number, nowMs: number): MockPhase {
  if (nowMs >= endMs) return "ended";
  return nowMs >= startMs ? "live" : "upcoming";
}

// Short labels for the last `weeks` Monday-based weeks, oldest first: "Nov 2",
// …, and "This wk" for the current one (dates of each week's Monday, in tz).
export function weekLabels(nowMs: number, tz: string, weeks = 7): string[] {
  const thisWeek = weekIndex(nowMs, tz);
  const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const out: string[] = [];
  for (let ago = weeks - 1; ago >= 0; ago--) {
    if (ago === 0) {
      out.push("This wk");
      continue;
    }
    const mondayDay = (thisWeek - ago) * 7 - 3; // day number of that week's Monday
    out.push(fmt.format(new Date(mondayDay * DAY_MS)));
  }
  return out;
}
