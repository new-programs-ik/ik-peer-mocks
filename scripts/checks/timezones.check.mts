import assert from "node:assert/strict";

// Country and time zone choices on the profile form (app/request/timezone.ts).
const tz = await import(new URL("../../app/request/timezone.ts", import.meta.url).href);
const zones = (country: string) => tz.timezonesForCountry(country).map((o: { iana: string }) => o.iana);

// US learners can pick Mountain time and Arizona as well as Pacific, Central and Eastern.
assert.deepEqual(zones("United States"), [
  "America/Los_Angeles",
  "America/Denver",
  "America/Phoenix",
  "America/Chicago",
  "America/New_York",
]);
assert.equal(tz.isTimezoneConsistent("United States", "America/Denver"), true);
assert.equal(tz.isTimezoneConsistent("United States", "America/Phoenix"), true);
assert.equal(tz.isTimezoneConsistent("India", "America/Denver"), false);
assert.equal(tz.countryForTimezone("America/Denver"), "United States");
assert.equal(tz.countryForTimezone("America/Phoenix"), "United States");

// Friendly labels, never the raw zone name.
assert.equal(tz.friendlyTz("America/Denver"), "MST");
assert.equal(tz.friendlyTz("America/Phoenix"), "Arizona time");

// India is unchanged.
assert.deepEqual(zones("India"), ["Asia/Kolkata"]);
assert.equal(tz.isTimezoneConsistent("India", "Asia/Kolkata"), true);

console.log("timezone checks passed");
