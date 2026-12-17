import Link from "next/link";
import { cn } from "./cn";

// Shared page scaffolding so every destination has the same width, padding,
// header rhythm, and tab pattern. Visual style stays from the design tokens.

export function PageContainer({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <main className={cn("animate-page mx-auto w-full max-w-4xl px-5 py-8 sm:px-8 sm:py-10", className)}>
      {children}
    </main>
  );
}

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          {title}
        </h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

// `tour`: the mark a page tour points at (lib/tours.ts).
export type TabItem = { key: string; label: string; count?: number; tour?: string };

// URL-driven tab row (deep-linkable, back-button friendly). `baseHref` + the
// `tab` query param select the active tab.
export function TabRow({
  tabs,
  active,
  baseHref,
}: {
  tabs: TabItem[];
  active: string;
  baseHref: string;
}) {
  return (
    <div className="mt-5 border-b border-border">
      <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label="Sections">
        {tabs.map((t) => {
          const on = t.key === active;
          return (
            <Link
              key={t.key}
              href={`${baseHref}?tab=${t.key}`}
              data-tour={t.tour}
              aria-current={on ? "page" : undefined}
              className={cn(
                "flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors",
                on
                  ? "border-foreground text-foreground"
                  : "border-transparent text-muted hover:border-border-strong hover:text-foreground",
              )}
            >
              {t.label}
              {t.count ? (
                <span
                  className={cn(
                    "num inline-flex min-w-[20px] items-center justify-center rounded-sm px-1.5 text-[12px] font-semibold leading-[20px]",
                    on ? "bg-hero text-on-hero" : "bg-surface-muted text-muted",
                  )}
                >
                  {t.count}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

// Consistent empty-state block for list pages.
export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mt-6 rounded-md border border-dashed border-border-strong bg-surface px-6 py-12 text-center">
      <h3 className="font-display text-lg font-semibold text-foreground">{title}</h3>
      {description && <p className="mx-auto mt-2 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}
