// Calendar-style date for list rows: small weekday over a big day number, in
// the viewer's time zone.
export function DateBlock({ iso, tz, muted = false }: { iso: string; tz: string; muted?: boolean }) {
  const d = new Date(iso);
  const wd = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: tz }).format(d);
  const day = new Intl.DateTimeFormat("en-US", { day: "numeric", timeZone: tz }).format(d);
  return (
    <span className="w-10 shrink-0 text-center leading-none">
      <span className="block text-[11px] font-semibold uppercase tracking-wide text-subtle">{wd}</span>
      <span className={`num mt-1 block text-2xl font-semibold ${muted ? "text-subtle" : "text-foreground"}`}>
        {day}
      </span>
    </span>
  );
}
