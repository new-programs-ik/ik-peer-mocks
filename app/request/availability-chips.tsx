// Shared, read-only presentation of availability windows as distinct chips.
// Each window is its own rounded pill with the DAY emphasized and the TIME RANGE
// secondary, so a set reads as N separate units (no run-together dot line).
// Times are shown EXACTLY (exact minutes, viewer's local tz) — display only.

type Window = { start_time: string; end_time: string };

function dayLabel(iso: string, tz: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}
function timeLabel(startIso: string, endIso: string, tz: string): string {
  const opts: Intl.DateTimeFormatOptions = { timeZone: tz, hour: "numeric", minute: "2-digit" };
  const start = new Date(startIso).toLocaleString("en-US", opts);
  const end = new Date(endIso).toLocaleString("en-US", opts);
  return `${start} – ${end}`;
}

export function AvailabilityChips({
  windows,
  tz,
  emptyText = "No times set.",
  className,
}: {
  windows: Window[];
  tz: string;
  emptyText?: string;
  className?: string;
}) {
  if (!windows || windows.length === 0) {
    return <p className={`text-sm text-muted ${className ?? ""}`}>{emptyText}</p>;
  }
  return (
    <div className={`flex flex-wrap gap-2 ${className ?? ""}`}>
      {windows.map((w, i) => (
        <div
          key={i}
          className="rounded-lg border border-border bg-surface px-3 py-1.5 leading-tight shadow-card"
        >
          <p className="text-[11px] font-semibold uppercase tracking-wide text-subtle">
            {dayLabel(w.start_time, tz)}
          </p>
          <p className="text-sm font-medium text-foreground">
            {timeLabel(w.start_time, w.end_time, tz)}
          </p>
        </div>
      ))}
    </div>
  );
}
