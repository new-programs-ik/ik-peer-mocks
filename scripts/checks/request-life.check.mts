import assert from "node:assert/strict";

// How long a request lives and when it holds one of the three places
// (lib/request-life.ts). The database applies the same rule in
// enforce_open_request_limit (migration 0035).
const r = await import(new URL("../../lib/request-life.ts", import.meta.url).href);

const now = Date.parse("2026-12-14T09:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();

assert.equal(r.OPEN_REQUEST_CAP, 3);
assert.equal(r.REQUEST_LIFE_DAYS, 7);

// ---- Expired? ----------------------------------------------------------------
assert.equal(r.isExpired(iso(now + 1000), now), false);
assert.equal(r.isExpired(iso(now - 1000), now), true);
// The very moment of expiry already counts as expired (the database counts a
// request only while expires_at is later than now).
assert.equal(r.isExpired(iso(now), now), true);
// No expiry on record: never expires.
assert.equal(r.isExpired(null, now), false);
assert.equal(r.isExpired(undefined, now), false);
// The database writes "+00:00", the browser ".000Z": same moment either way.
assert.equal(r.isExpired("2026-12-14T08:59:59+00:00", now), true);

// ---- Does it hold one of the three places? ------------------------------------
assert.equal(r.holdsPlace({ status: "open", expires_at: iso(now + DAY) }, now), true);
assert.equal(r.holdsPlace({ status: "open", expires_at: null }, now), true);
// Open in the database but past its expiry: the place is free again.
assert.equal(r.holdsPlace({ status: "open", expires_at: iso(now - DAY) }, now), false);
// Closed (full, or closed by the owner) never holds a place.
assert.equal(r.holdsPlace({ status: "closed", expires_at: iso(now + DAY) }, now), false);
assert.equal(r.holdsPlace({ status: null, expires_at: null }, now), false);

assert.equal(
  r.placesUsed(
    [
      { status: "open", expires_at: iso(now + DAY) },
      { status: "open", expires_at: iso(now - 1) },
      { status: "closed", expires_at: iso(now + DAY) },
      { status: "open", expires_at: null },
    ],
    now,
  ),
  2,
);
assert.equal(r.placesUsed([], now), 0);

// ---- When a new request expires -----------------------------------------------
// Seven days after posting...
assert.equal(r.expiryFor(now, []), iso(now + 7 * DAY));
assert.equal(r.expiryFor(now, [iso(now + 2 * DAY), iso(now + 5 * DAY)]), iso(now + 7 * DAY));
// ...or when its last free time ends, if that is later (a free time on day 7
// can end after the 7-day mark; the request must not expire before it).
const lateEnd = iso(now + 7 * DAY + 10 * 60 * 60 * 1000);
assert.equal(r.expiryFor(now, [iso(now + 2 * DAY), lateEnd]), lateEnd);
assert.equal(r.expiryFor(now, [lateEnd, iso(now + 2 * DAY)]), lateEnd);
// An unreadable time is ignored, never turned into "Invalid Date".
assert.equal(r.expiryFor(now, ["not a date"]), iso(now + 7 * DAY));

// ---- Can anyone still book it? -------------------------------------------------
// A mock is 90 minutes, so a free time can be booked while more than 90 minutes
// of it lie ahead. Booked and replaced free times can't be booked again.
const H = 60 * 60 * 1000;
const ft = (start: number, end: number, status = "open") => ({ status, start_time: iso(start), end_time: iso(end) });
assert.equal(r.canStillBeBooked([ft(now + H, now + 5 * H)], now), true);
assert.equal(r.canStillBeBooked([ft(now - 2 * H, now + 3 * H)], now), true); // started, 3 hours left
assert.equal(r.canStillBeBooked([ft(now - 3 * H, now + 1.5 * H)], now), false); // exactly 90 minutes left: too late
assert.equal(r.canStillBeBooked([ft(now - 5 * H, now - H)], now), false); // over
assert.equal(r.canStillBeBooked([ft(now + H, now + 5 * H, "booked")], now), false);
assert.equal(r.canStillBeBooked([ft(now + H, now + 5 * H, "closed")], now), false);
assert.equal(r.canStillBeBooked([], now), false);
assert.equal(r.canStillBeBooked([ft(now - 5 * H, now - H), ft(now + H, now + 4 * H)], now), true); // one is enough

console.log("request-life checks passed");
