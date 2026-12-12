// The four pilot timezones (IANA) the platform standardizes on.
export const PILOT_TIMEZONES = {
  india: "Asia/Kolkata",
  pacific: "America/Los_Angeles",
  central: "America/Chicago",
  eastern: "America/New_York",
} as const;

// Friendly label for a stored IANA timezone (the reverse of the importer's
// four-zone IST/PST/CST/EST -> IANA mapping, plus a few extras). Falls back to
// the IANA name itself when there's no friendly abbreviation.
const FRIENDLY: Record<string, string> = {
  "America/Los_Angeles": "PST",
  "America/Denver": "MST",
  "America/Phoenix": "Arizona time",
  "America/Chicago": "CST",
  "America/New_York": "EST",
  "America/Toronto": "EST",
  "Asia/Kolkata": "IST",
  "Europe/London": "GMT",
  "Europe/Berlin": "CET",
  "Asia/Singapore": "SGT",
};

export function friendlyTz(iana: string): string {
  return FRIENDLY[iana] ?? iana;
}

// --- Constrained country + timezone options (onboarding / profile-edit) ------
// The pilot supports exactly two countries; timezone is driven by country.
export const PILOT_COUNTRIES = ["India", "United States"] as const;
export const INDIA_TIMEZONE = PILOT_TIMEZONES.india; // Asia/Kolkata (IST)

export type TzOption = { iana: string; label: string };

// US choices, west to east. Arizona is separate from Mountain because it does
// not change its clocks for daylight saving.
export const US_TIMEZONES: TzOption[] = [
  { iana: PILOT_TIMEZONES.pacific, label: "PST — Pacific (Los Angeles)" },
  { iana: "America/Denver", label: "MST — Mountain (Denver)" },
  { iana: "America/Phoenix", label: "MST — Arizona (Phoenix, no daylight saving)" },
  { iana: PILOT_TIMEZONES.central, label: "CST — Central (Chicago)" },
  { iana: PILOT_TIMEZONES.eastern, label: "EST — Eastern (New York)" },
];

const INDIA_TZ_OPTION: TzOption = { iana: INDIA_TIMEZONE, label: "IST — India (Kolkata)" };

// The timezone choices for a chosen country: India has exactly one (IST); the US
// has five (Pacific, Mountain, Arizona, Central, Eastern); any other / unset
// country has none.
export function timezonesForCountry(country: string | null | undefined): TzOption[] {
  if (country === "India") return [INDIA_TZ_OPTION];
  if (country === "United States") return US_TIMEZONES;
  return [];
}

// True when the stored timezone is consistent with the chosen country
// (India => Asia/Kolkata; US => one of the US zones above). Used for the
// server-side validation on save.
export function isTimezoneConsistent(
  country: string | null | undefined,
  tz: string | null | undefined,
): boolean {
  const opts = timezonesForCountry(country);
  if (opts.length === 0) return false; // country must be one of the two pilots
  return !!tz && opts.some((o) => o.iana === tz);
}

// Country derived from a supported timezone. Returns null for any timezone
// the profile form does not offer (caller should leave such rows unchanged).
export function countryForTimezone(tz: string): string | null {
  if (tz === PILOT_TIMEZONES.india) return "India";
  if (US_TIMEZONES.some((o) => o.iana === tz)) return "United States";
  return null;
}
