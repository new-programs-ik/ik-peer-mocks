import { Card } from "@/components/ui/card";

// Tasteful loading treatment while matching computes (the AI call adds a moment).
// The shapes shimmer; they hold still under prefers-reduced-motion.
export function MatchesSkeleton() {
  return (
    <div>
      <div className="mt-2 h-4 w-72 max-w-full sk rounded" />
      <ul className="mt-6 space-y-4">
        {[0, 1, 2, 3].map((i) => (
          <li key={i}>
            <Card>
              <div className="flex items-start gap-4">
                <div className="h-10 w-10 shrink-0 sk rounded-full" />
                <div className="flex-1 space-y-3">
                  <div className="h-4 w-40 sk rounded" />
                  <div className="h-3 w-56 max-w-full sk rounded" />
                  <div className="h-3 w-full sk rounded" />
                  <div className="h-3 w-2/3 sk rounded" />
                </div>
              </div>
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
