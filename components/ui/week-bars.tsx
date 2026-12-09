import { cn } from "./cn";

// Last-N-weeks activity bars (oldest → this week). Weeks with mocks are IK
// blue; empty weeks show a short grey stub so the rhythm is still visible.
export function WeekBars({ counts, className }: { counts: number[]; className?: string }) {
  const max = Math.max(1, ...counts);
  const total = counts.reduce((a, b) => a + b, 0);
  return (
    <div className={className}>
      <div
        className="flex h-20 items-end gap-2"
        role="img"
        aria-label={`Mocks per week over the last ${counts.length} weeks, oldest first: ${counts.join(", ")}`}
      >
        {counts.map((c, i) => (
          <span
            key={i}
            className={cn(
              "animate-bar flex-1 rounded-t-sm",
              c > 0 ? (i === counts.length - 1 ? "bg-primary" : "bg-primary/70") : "bg-border",
            )}
            style={
              {
                height: c > 0 ? `${Math.max(18, (c / max) * 100)}%` : "6%",
                "--i": i,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs font-medium text-subtle">
        <span>{counts.length} weeks ago</span>
        <span>
          {total} mock{total === 1 ? "" : "s"} · this week →
        </span>
      </div>
    </div>
  );
}
