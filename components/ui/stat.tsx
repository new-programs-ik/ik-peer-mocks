import { CountUp } from "./count-up";
import { cn } from "./cn";

const FRAME = "border-t-2 border-foreground pt-3";
const LABEL = "mt-2 text-sm font-medium text-muted";

// Scoreboard stat: a bold 2px rule, a big display number that counts up, and a
// short label. `value === null` shows an em dash (no data yet).
export function Stat({
  value,
  label,
  decimals = 0,
  pad = 0,
  className,
}: {
  value: number | null;
  label: string;
  decimals?: number;
  pad?: number;
  className?: string;
}) {
  return (
    <div className={cn(FRAME, className)}>
      {value === null ? (
        <span className="num block text-4xl font-semibold text-subtle sm:text-5xl">—</span>
      ) : (
        <CountUp value={value} decimals={decimals} pad={pad} className="num block text-4xl font-semibold sm:text-5xl" />
      )}
      <p className={LABEL}>{label}</p>
    </div>
  );
}

// Same frame for a word instead of a number (e.g. reliability "Excellent"),
// with an optional one-line explanation underneath.
export function StatText({
  value,
  label,
  caption,
  className,
}: {
  value: string;
  label: string;
  caption?: string;
  className?: string;
}) {
  return (
    <div className={cn(FRAME, className)}>
      <span className="block font-display text-3xl font-semibold leading-[1.15] tracking-tight sm:text-4xl">
        {value}
      </span>
      <p className={LABEL}>{label}</p>
      {caption && <p className="mt-0.5 text-xs text-subtle">{caption}</p>}
    </div>
  );
}
