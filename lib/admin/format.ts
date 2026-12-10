// One date format for the whole admin panel: always UTC, and labelled as such.
// Fixing the zone (instead of using whoever's computer is formatting) means the
// server and the browser produce the same text — the admin learner page used to
// show a React hydration error because the server wrote UTC and the browser
// rewrote it in the admin's local time.
const ADMIN_TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function adminTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${ADMIN_TIME.format(d)} UTC`;
}
