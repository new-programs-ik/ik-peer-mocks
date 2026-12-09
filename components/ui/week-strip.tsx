import { cn } from "./cn";

// Last-N-weeks activity as a row of equal tiles (oldest → this week): an empty
// outline for a week with no mocks, light blue for 1, full IK blue for 2+, with
// the count inside and the week's date underneath. Reads clearly even with
// very little data (a bar chart with one tall bar didn't).
export function WeekStrip({
  counts,
  labels,
  className,
}: {
  counts: number[];
  labels: string[];
  className?: string;
}) {
  return (
    <div className={className}>
      <ol
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(${counts.length}, minmax(0, 1fr))` }}
        aria-label={`Mocks per week, oldest first: ${counts.map((c, i) => `${labels[i]} ${c}`).join(", ")}`}
      >
        {counts.map((c, i) => (
          <li key={i} className="min-w-0 text-center" style={{ "--i": i } as React.CSSProperties}>
            <span
              className={cn(
                "animate-rise flex h-12 items-center justify-center rounded-md",
                c === 0 && "border border-dashed border-border-strong",
                c === 1 && "bg-primary/35 text-foreground",
                c >= 2 && "bg-primary text-on-primary",
              )}
              aria-hidden="true"
            >
              {c > 0 && <span className="num text-xl font-semibold">{c}</span>}
            </span>
            <span
              className={cn(
                "mt-1.5 block truncate text-[11px] font-medium",
                i === counts.length - 1 ? "text-foreground" : "text-subtle",
              )}
            >
              {labels[i]}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
