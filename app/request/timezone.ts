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

// Country derived from a pilot timezone. Returns null for any timezone that
// isn't one of the four pilot zones (caller should leave such rows unchanged).
export function countryForTimezone(tz: string): string | null {
  if (tz === PILOT_TIMEZONES.india) return "India";
  if (
    tz === PILOT_TIMEZONES.pacific ||
    tz === PILOT_TIMEZONES.central ||
    tz === PILOT_TIMEZONES.eastern
  ) {
    return "United States";
  }
  return null;
}
