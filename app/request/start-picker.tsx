import { validStarts } from "./availability";

// A dropdown of valid 90-minute START times within a chosen window (viewer's
// local time). Only offers starts where start+90min fits and that are future.
export function StartPicker({
  windowStartIso,
  windowEndIso,
  tz,
  value,
  onChange,
}: {
  windowStartIso: string;
  windowEndIso: string;
  tz: string;
  value: string;
  onChange: (iso: string) => void;
}) {
  const starts = validStarts(windowStartIso, windowEndIso, tz);
  if (starts.length === 0) {
    return (
      <p className="mt-2 text-xs text-warning">
        This window is too short (or fully in the past) for a 90-minute session.
      </p>
    );
  }
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="mt-2 rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-ring"
    >
      <option value="">Pick a 90-min start…</option>
      {starts.map((s) => (
        <option key={s.value} value={s.value} className="bg-surface text-foreground">
          {s.label}
        </option>
      ))}
    </select>
  );
}
