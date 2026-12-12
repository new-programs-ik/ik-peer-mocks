import assert from "node:assert/strict";

// Time rules behind the pickers (app/request/availability.ts).
const a = await import(new URL("../../app/request/availability.ts", import.meta.url).href);
const LA = "America/Los_Angeles"; // UTC-8 in December
const before = Date.parse("2026-12-12T00:00:00Z");

// ---- Booking: half-hour starts inside someone's free window ----------------
// 6:00 - 10:00 PM Pacific on Tue, Dec 15.
const ws = "2026-12-16T02:00:00.000Z";
const we = "2026-12-16T06:00:00.000Z";
const c = a.startChoices(ws, we, LA, before);
assert.deepEqual(
  c.map((x: { time: string }) => x.time),
  ["6:00 PM", "6:30 PM", "7:00 PM", "7:30 PM", "8:00 PM", "8:30 PM"],
);
assert.equal(c[0].value, ws);
assert.equal(c[0].day, "Tue, Dec 15");
assert.equal(c[5].value, "2026-12-16T04:30:00.000Z"); // 8:30 PM + 90 min ends exactly at 10:00 PM

// Starts that have already passed are not offered (now = 7:10 PM Pacific).
assert.deepEqual(
  a.startChoices(ws, we, LA, Date.parse("2026-12-16T03:10:00Z")).map((x: { time: string }) => x.time),
  ["7:30 PM", "8:00 PM", "8:30 PM"],
);

// A window that starts off the half hour counts from its own start.
assert.deepEqual(
  a.startChoices("2026-12-16T02:15:00.000Z", "2026-12-16T05:00:00.000Z", LA, before).map((x: { time: string }) => x.time),
  ["6:15 PM", "6:45 PM", "7:15 PM"],
);

// A window that crosses midnight for the viewer carries the right day on each start.
const late = a.startChoices("2026-12-16T07:00:00.000Z", "2026-12-16T11:00:00.000Z", LA, before);
assert.deepEqual(
  late.map((x: { day: string; time: string }) => `${x.day} ${x.time}`),
  [
    "Tue, Dec 15 11:00 PM",
    "Tue, Dec 15 11:30 PM",
    "Wed, Dec 16 12:00 AM",
    "Wed, Dec 16 12:30 AM",
    "Wed, Dec 16 1:00 AM",
    "Wed, Dec 16 1:30 AM",
  ],
);

// Too short for 90 minutes: nothing to offer.
assert.deepEqual(a.startChoices(ws, "2026-12-16T03:00:00.000Z", LA, before), []);

// ---- Posting: presets and "other time" --------------------------------------
const day = "2026-12-14"; // a Monday
assert.deepEqual(a.makeWindow(day, 17, 240), { date: day, startH: "17", startM: "00", endH: "21", endM: "00" });
assert.deepEqual(a.makeWindow(day, 22, 90), { date: day, startH: "22", startM: "00", endH: "23", endM: "30" });
// Ending at midnight, and running past it, are both "the next day".
assert.deepEqual(a.makeWindow(day, 21, 180), { date: day, startH: "21", startM: "00", endH: "00", endM: "00" });
assert.deepEqual(a.makeWindow(day, 22, 180), { date: day, startH: "22", startM: "00", endH: "01", endM: "00" });

assert.deepEqual(
  a.DAY_PARTS.map(
    (p: { label: string; startH: number; endH: number }) =>
      `${p.label} ${a.timeRangeLabel(a.makeWindow(day, p.startH, (p.endH - p.startH) * 60))}`,
  ),
  ["Morning 8:00 AM – 12:00 PM", "Afternoon 12:00 – 5:00 PM", "Evening 5:00 – 9:00 PM", "Night 9:00 PM – 12:00 AM"],
);
assert.equal(a.timeRangeLabel(a.makeWindow(day, 22, 180)), "10:00 PM – 1:00 AM (next day)");
assert.equal(a.timeRangeLabel(a.makeWindow(day, 22, 90)), "10:00 – 11:30 PM");
assert.equal(a.windowLabel(a.makeWindow(day, 17, 240)), "Mon, Dec 14 · 5:00 – 9:00 PM");
assert.equal(a.hourLabel(6), "6 AM");
assert.equal(a.hourLabel(12), "12 PM");
assert.equal(a.hourLabel(22), "10 PM");

// ---- Free times become stored (UTC) slots -----------------------------------
const s = a.windowsToSlots([a.makeWindow(day, 21, 180), a.makeWindow(day, 22, 180), a.makeWindow(day, 17, 240)], LA);
assert.deepEqual(s.errors, {});
assert.deepEqual(s.slots, [
  { start: "2026-12-15T05:00:00.000Z", end: "2026-12-15T08:00:00.000Z" }, // 9 PM - midnight
  { start: "2026-12-15T06:00:00.000Z", end: "2026-12-15T09:00:00.000Z" }, // 10 PM - 1 AM next day
  { start: "2026-12-15T01:00:00.000Z", end: "2026-12-15T05:00:00.000Z" }, // 5 - 9 PM
]);
// A stored slot that crosses midnight opens in the edit form as the same free time.
assert.deepEqual(
  a.slotToWindow("2026-12-15T06:00:00.000Z", "2026-12-15T09:00:00.000Z", LA),
  a.makeWindow(day, 22, 180),
);
// A start in the past is still refused when the form asks for it.
assert.equal(
  a.windowsToSlots([a.makeWindow(day, 17, 240)], LA, {
    minStartMs: Date.parse("2026-12-20T00:00:00Z"),
    tooSoonMsg: "Pick a time in the future.",
  }).errors[0],
  "Pick a time in the future.",
);

// A free time that overlaps one already chosen is refused; one that only touches it is fine.
const evening = a.makeWindow(day, 17, 240); // 5 - 9 PM
assert.equal(a.overlapsAny([evening], a.makeWindow(day, 20, 120), LA), true); // 8 - 10 PM
assert.equal(a.overlapsAny([evening], a.makeWindow(day, 21, 180), LA), false); // 9 PM - 12 AM starts as it ends
assert.equal(a.overlapsAny([a.makeWindow(day, 22, 180)], a.makeWindow(day, 21, 180), LA), true); // both cover 10 PM - midnight
assert.equal(a.overlapsAny([a.makeWindow(day, 22, 180)], a.makeWindow("2026-12-15", 8, 240), LA), false); // ends 1 AM, next starts 8 AM
assert.equal(a.overlapsAny([evening], a.makeWindow("2026-12-15", 17, 240), LA), false); // same hours, another day
assert.equal(a.overlapsAny([], evening, LA), false);

// ---- The day list, in the learner's own time zone ---------------------------
const now = Date.parse("2026-12-12T07:30:00Z"); // 11:30 PM on Fri, Dec 11 in Los Angeles
const days = a.dayOptions(LA, now);
assert.equal(a.DAYS_AHEAD, 7);
assert.equal(days.length, 8); // today plus the next 7 days (a request lives 7 days)
assert.deepEqual(days.slice(0, 3), [
  { ymd: "2026-12-11", label: "Today" },
  { ymd: "2026-12-12", label: "Sat 12" },
  { ymd: "2026-12-13", label: "Sun 13" },
]);
assert.equal(days[7].ymd, "2026-12-18");
assert.equal(a.dayOptions("Asia/Kolkata", now)[0].ymd, "2026-12-12"); // already Saturday in India

// Editing a request: only days up to the request's expiry are offered.
const until = Date.parse("2026-12-14T17:00:00Z"); // 9:00 AM on Mon, Dec 14 in Los Angeles
assert.deepEqual(
  a.dayOptions(LA, now, until).map((d: { ymd: string }) => d.ymd),
  ["2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"],
);
// Expiry exactly at midnight: nothing can fit on the day that starts then.
assert.deepEqual(
  a.dayOptions(LA, now, Date.parse("2026-12-14T08:00:00Z")).map((d: { ymd: string }) => d.ymd),
  ["2026-12-11", "2026-12-12", "2026-12-13"],
);
// A day is offered only if the earliest free time on it (6:00 - 7:30 AM) can
// end by the expiry. Expiry at 7:00 AM Monday: nothing fits on Monday.
assert.deepEqual(
  a.dayOptions(LA, now, Date.parse("2026-12-14T15:00:00Z")).map((d: { ymd: string }) => d.ymd),
  ["2026-12-11", "2026-12-12", "2026-12-13"],
);
// Expiry at 7:30 AM Monday: the earliest one just fits.
assert.equal(a.dayOptions(LA, now, Date.parse("2026-12-14T15:30:00Z")).length, 4);
// Expiry further out than the 7 days on offer changes nothing; none on record = no limit.
assert.equal(a.dayOptions(LA, now, Date.parse("2027-01-31T00:00:00Z")).length, 8);
assert.equal(a.dayOptions(LA, now, null).length, 8);
// Already expired: no day to offer.
assert.deepEqual(a.dayOptions(LA, now, now - 1000), []);

// A new free time must end by the request's expiry.
const sunEvening = a.makeWindow("2026-12-13", 17, 240); // ends 9 PM Sun = 05:00 UTC Mon
assert.equal(a.endsAfter(sunEvening, LA, Date.parse("2026-12-14T05:00:00Z")), false); // ends exactly then: fine
assert.equal(a.endsAfter(sunEvening, LA, Date.parse("2026-12-14T04:59:00Z")), true);
assert.equal(a.endsAfter(a.makeWindow("2026-12-13", 22, 180), LA, Date.parse("2026-12-14T08:00:00Z")), true); // runs to 1 AM Mon
assert.equal(a.endsAfter(a.makeWindow("2026-12-14", 8, 240), LA, until), true); // Mon 8 AM - 12 PM, expiry 9 AM

// ---- Editing a request: free times that have already started ----------------
// They are left out of the form (they can't be changed any more), so an edit
// to the topic is never blocked by "this time has already started".
const editNow = Date.parse("2026-12-15T18:00:00Z");
const stored = [
  { id: "a", start_time: "2026-12-14T17:00:00+00:00", status: "booked" }, // yesterday
  { id: "b", start_time: "2026-12-15T17:00:00+00:00", status: "open" }, // started an hour ago
  { id: "c", start_time: "2026-12-15T18:00:00+00:00", status: "open" }, // starts this very moment
  { id: "d", start_time: "2026-12-16T17:00:00+00:00", status: "open" }, // tomorrow
];
const split = a.splitByStarted(stored, editNow);
assert.deepEqual(split.started.map((x: { id: string }) => x.id), ["a", "b", "c"]);
assert.deepEqual(split.upcoming.map((x: { id: string }) => x.id), ["d"]);
assert.equal(split.upcoming[0], stored[3]); // the rows themselves, untouched
assert.deepEqual(a.splitByStarted([], editNow), { upcoming: [], started: [] });

// "Did the free times change?" compares what is listed, in any order.
const w1 = a.makeWindow("2026-12-16", 17, 240);
const w2 = a.makeWindow("2026-12-17", 8, 240);
const w3 = a.makeWindow("2026-12-17", 12, 300);
assert.equal(a.sameWindows([w1, w2], [w2, w1]), true);
assert.equal(a.sameWindows([w1, w2], [{ ...w1 }, { ...w2 }]), true); // equal values, not the same objects
assert.equal(a.sameWindows([], []), true);
assert.equal(a.sameWindows([w1, w2], [w1]), false);
assert.equal(a.sameWindows([w1, w2], [w1, w3]), false);
assert.equal(a.sameWindows([w1, w1], [w1, w2]), false);
assert.equal(a.sameWindows([w1], []), false);

// A part of the day that has already started can't be picked.
assert.equal(a.startsBefore("2026-12-11", 21, LA, now), true); // 9 PM tonight has passed
assert.equal(a.startsBefore("2026-12-12", 8, LA, now), false); // tomorrow morning has not

// Reschedule: the mock's current start is recognised however the time is written
// (the database says "+00:00", the picker says ".000Z"), so it can be greyed out.
assert.equal(a.sameInstant("2026-12-16T07:00:00+00:00", "2026-12-16T07:00:00.000Z"), true);
assert.equal(a.sameInstant("2026-12-16T12:30:00+05:30", "2026-12-16T07:00:00.000Z"), true);
assert.equal(a.sameInstant("2026-12-16T07:30:00+00:00", "2026-12-16T07:00:00.000Z"), false);
assert.equal(a.sameInstant("", "2026-12-16T07:00:00.000Z"), false);
assert.equal(a.sameInstant(null, "2026-12-16T07:00:00.000Z"), false);
assert.equal(a.sameInstant("not a time", "not a time"), false);

console.log("time-picker checks passed");
