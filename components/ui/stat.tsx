import { CountUp } from "./count-up";
import { cn } from "./cn";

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
    <div className={cn("border-t-2 border-foreground pt-3", className)}>
      {value === null ? (
        <span className="num block text-4xl font-semibold text-subtle sm:text-5xl">—</span>
      ) : (
        <CountUp value={value} decimals={decimals} pad={pad} className="num block text-4xl font-semibold sm:text-5xl" />
      )}
      <p className="mt-2 text-sm font-medium text-muted">{label}</p>
    </div>
  );
}
