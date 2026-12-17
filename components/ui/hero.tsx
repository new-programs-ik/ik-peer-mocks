import { cn } from "./cn";
import { Spotlight } from "@/components/motion/spotlight";

// The IK-blue "next mock" block — the one loud surface on a page. Eyebrow +
// display title + sub on the left, an optional scoreboard element (countdown /
// big number) on the right, actions underneath. Same blue in light and dark.
// A soft light sits on it (`.hero-spot`) and follows the mouse on a laptop.
export function HeroBlock({
  eyebrow,
  title,
  sub,
  actions,
  aside,
  className,
  tour,
}: {
  eyebrow: string;
  title: React.ReactNode;
  sub?: React.ReactNode;
  actions?: React.ReactNode;
  aside?: React.ReactNode;
  className?: string;
  // The mark a page tour points at (lib/tours.ts).
  tour?: string;
}) {
  return (
    <section
      data-tour={tour}
      className={cn("hero-spot animate-rise rounded-md bg-hero p-5 text-on-hero sm:px-7 sm:py-6", className)}
    >
      <Spotlight />
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-hero-muted">{eyebrow}</p>
          <h2 className="mt-1.5 font-display text-xl font-semibold leading-tight tracking-tight sm:text-2xl">
            {title}
          </h2>
          {sub && <p className="mt-1.5 text-sm text-hero-muted">{sub}</p>}
          {actions && <div className="mt-4 flex flex-wrap items-center gap-3">{actions}</div>}
        </div>
        {aside && <div className="sm:text-right">{aside}</div>}
      </div>
    </section>
  );
}

// Quiet text link for use on the blue block (e.g. "Details").
export const heroLinkClass =
  "text-sm font-semibold text-on-hero underline decoration-white/40 underline-offset-4 transition-colors hover:decoration-white";
