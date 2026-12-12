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
assert.equal(days.length, 15); // today plus the next 14 days
assert.deepEqual(days.slice(0, 3), [
  { ymd: "2026-12-11", label: "Today" },
  { ymd: "2026-12-12", label: "Sat 12" },
  { ymd: "2026-12-13", label: "Sun 13" },
]);
assert.equal(days[14].ymd, "2026-12-25");
assert.equal(a.dayOptions("Asia/Kolkata", now)[0].ymd, "2026-12-12"); // already Saturday in India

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
