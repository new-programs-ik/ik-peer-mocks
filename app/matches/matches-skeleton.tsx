import { Card } from "@/components/ui/card";

// Tasteful loading treatment while matching computes (the AI call adds a moment).
// Pulses are disabled under prefers-reduced-motion.
export function MatchesSkeleton() {
  return (
    <div>
      <div className="mt-2 h-4 w-72 max-w-full animate-pulse rounded bg-surface-muted motion-reduce:animate-none" />
      <ul className="mt-6 space-y-4">
        {[0, 1, 2, 3].map((i) => (
          <li key={i}>
            <Card className="motion-reduce:animate-none">
              <div className="flex items-start gap-4">
                <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-surface-muted motion-reduce:animate-none" />
                <div className="flex-1 space-y-3">
                  <div className="h-4 w-40 animate-pulse rounded bg-surface-muted motion-reduce:animate-none" />
                  <div className="h-3 w-56 max-w-full animate-pulse rounded bg-surface-muted motion-reduce:animate-none" />
                  <div className="h-3 w-full animate-pulse rounded bg-surface-muted motion-reduce:animate-none" />
                  <div className="h-3 w-2/3 animate-pulse rounded bg-surface-muted motion-reduce:animate-none" />
                </div>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
