import { cn } from "./cn";
import { GrowTarget } from "@/components/motion/grow";

// Loading placeholders shown the instant a page is clicked (via each route's
// loading.tsx), so navigation never looks frozen while the server works. The
// grey shapes shimmer (`.sk` in globals.css; still under reduced motion).

export function Bar({ className }: { className?: string }) {
  return <div className={cn("sk rounded", className)} />;
}

// Page shell: the real title (so the page "arrives" immediately) + an
// announced, visually hidden "Loading" for screen readers.
export function LoadingPage({
  title,
  description = true,
  children,
}: {
  title?: string;
  description?: boolean;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-4xl px-5 py-8 sm:px-8 sm:py-10">
      <p role="status" className="sr-only">Loading…</p>
      <div aria-hidden="true">
        {title ? (
          <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            {title}
          </h1>
        ) : (
          <Bar className="h-9 w-56" />
        )}
        {description && <Bar className="mt-3 h-4 w-72 max-w-full" />}
        {children}
      </div>
    </main>
  );
}

// Blue hero block placeholder (Home, session page).
export function HeroSkeleton() {
  return (
    <div className="hero-spot rounded-md bg-hero p-5 sm:px-7 sm:py-6">
      <div className="sk sk-hero h-3 w-24 rounded" />
      <div className="sk sk-hero mt-3 h-6 w-2/3 rounded" />
      <div className="sk sk-hero mt-3 h-4 w-1/2 rounded" />
      <div className="sk sk-hero mt-5 h-9 w-32 rounded-md" />
    </div>
  );
}

// A stack of plain row/card placeholders. With `growKey`, the first row is
// where a page that was just left shrinks back to (see components/motion/grow).
export function RowsSkeleton({
  rows = 3,
  tall = false,
  growKey,
}: {
  rows?: number;
  tall?: boolean;
  growKey?: string;
}) {
  return (
    <ul className="mt-6 space-y-3">
      {Array.from({ length: rows }, (_, i) => {
        const row = (
          <div className="rounded-md border border-border bg-surface p-4">
            <Bar className="h-4 w-1/2" />
            <Bar className="mt-2 h-3.5 w-2/3" />
            {tall && <Bar className="mt-4 h-9 w-36" />}
          </div>
        );
        return <li key={i}>{i === 0 && growKey ? <GrowTarget growKey={growKey}>{row}</GrowTarget> : row}</li>;
      })}
    </ul>
  );
}
