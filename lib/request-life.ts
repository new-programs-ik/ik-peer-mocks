// How long a request lives, and when it holds one of a learner's three places.
// Pure rules (no I/O), shared by the post form, My Requests and the cap check.
// The database applies the same counting rule in enforce_open_request_limit
// (migration 0035); keep the two in step.

export const OPEN_REQUEST_CAP = 3;
export const REQUEST_LIFE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;
const MOCK_MS = 90 * 60 * 1000; // a booked mock is 90 minutes

// Has the request passed its expiry? The moment of expiry itself counts as
// expired. No expiry on record means it never expires.
export function isExpired(expiresAt: string | null | undefined, nowMs: number): boolean {
  if (!expiresAt) return false;
  const t = new Date(expiresAt).getTime();
  return Number.isFinite(t) && t <= nowMs;
}

// A request holds a place while it is open and has not expired. (Nothing flips
// an expired request to "closed" in the database, so the status alone is not
// enough.)
export function holdsPlace(
  r: { status: string | null; expires_at: string | null },
  nowMs: number,
): boolean {
  return r.status === "open" && !isExpired(r.expires_at, nowMs);
}

// How many of the three places these requests use.
export function placesUsed(
  rows: { status: string | null; expires_at: string | null }[],
  nowMs: number,
): number {
  return rows.filter((r) => holdsPlace(r, nowMs)).length;
}

// Can anyone still book one of these free times? A mock is 90 minutes, so a
// free time counts while more than 90 minutes of it lie ahead. Booked and
// replaced free times can't be booked again.
export function canStillBeBooked(
  slots: { status: string | null; end_time: string }[],
  nowMs: number,
): boolean {
  return slots.some((s) => s.status === "open" && new Date(s.end_time).getTime() - MOCK_MS > nowMs);
}

// When a request posted now expires: seven days from now, or when its last free
// time ends if that is later, so it never expires while a time is still ahead.
export function expiryFor(nowMs: number, slotEnds: string[]): string {
  let latest = nowMs + REQUEST_LIFE_DAYS * DAY_MS;
  for (const end of slotEnds) {
    const t = new Date(end).getTime();
    if (Number.isFinite(t) && t > latest) latest = t;
  }
  return new Date(latest).toISOString();
}
