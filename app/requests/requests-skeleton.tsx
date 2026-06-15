// Loading placeholder for the request cards while signals load.
export function RequestsSkeleton() {
  return (
    <ul className="mt-6 space-y-5" aria-hidden="true">
      {[0, 1].map((i) => (
        <li key={i}>
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <div className="flex items-start justify-between gap-3">
              <div className="w-2/3 space-y-2">
                <div className="h-5 w-1/2 animate-pulse rounded bg-surface-muted" />
                <div className="h-3.5 w-2/3 animate-pulse rounded bg-surface-muted" />
              </div>
              <div className="h-5 w-16 animate-pulse rounded-full bg-surface-muted" />
            </div>
            <div className="mt-3 flex gap-1.5">
              <div className="h-6 w-20 animate-pulse rounded-full bg-surface-muted" />
              <div className="h-6 w-24 animate-pulse rounded-full bg-surface-muted" />
            </div>
            <div className="mt-4 h-14 animate-pulse rounded-xl bg-surface-muted" />
            <div className="mt-4 flex gap-2">
              <div className="h-7 w-32 animate-pulse rounded-full bg-surface-muted" />
              <div className="h-7 w-28 animate-pulse rounded-full bg-surface-muted" />
            </div>
            <div className="mt-5 border-t border-border pt-4">
              <div className="h-9 w-36 animate-pulse rounded-lg bg-surface-muted" />
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
