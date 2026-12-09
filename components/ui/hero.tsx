import { cn } from "./cn";

// The IK-blue "next mock" block — the one loud surface on a page. Eyebrow +
// display title + sub on the left, an optional scoreboard element (countdown /
// big number) on the right, actions underneath. Same blue in light and dark.
export function HeroBlock({
  eyebrow,
  title,
  sub,
  actions,
  aside,
  className,
}: {
  eyebrow: string;
  title: React.ReactNode;
  sub?: React.ReactNode;
  actions?: React.ReactNode;
  aside?: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("animate-rise rounded-md bg-hero p-6 text-on-hero sm:p-8", className)}>
      <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-hero-muted">{eyebrow}</p>
          <h2 className="mt-2 font-display text-2xl font-semibold leading-tight tracking-tight sm:text-[30px]">
            {title}
          </h2>
          {sub && <p className="mt-2 text-[15px] text-hero-muted">{sub}</p>}
          {actions && <div className="mt-6 flex flex-wrap items-center gap-3">{actions}</div>}
        </div>
        {aside && <div className="sm:text-right">{aside}</div>}
      </div>
    </section>
  );
}

// Quiet text link for use on the blue block (e.g. "Details").
export const heroLinkClass =
  "text-sm font-semibold text-on-hero underline decoration-white/40 underline-offset-4 transition-colors hover:decoration-white";
