import { requireAdmin } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";
import { getDisputedSessions } from "@/lib/admin/data";
import { DisputeResolver } from "./dispute-resolver";

function fmt(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  } catch {
    return iso;
  }
}

export default async function AdminDisputes() {
  const ctx = await requireAdmin();
  await logAdmin(ctx.learnerId, "view_directory", { detail: { view: "disputes" } });

  const rows = await getDisputedSessions();

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">Disputed sessions</h1>
        <p className="mt-1 text-sm text-muted">
          Both participants reported the other as a no-show. Resolve by assigning the no-show to one
          participant (applies the reliability penalty) or confirming no-fault (no penalty).
        </p>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-md border border-dashed border-border-strong bg-surface px-6 py-12 text-center text-sm text-subtle">
          No disputes to resolve. 🎉
        </div>
      ) : (
        <ul className="space-y-4">
          {rows.map((s) => (
            <li key={s.id}>
              <div className="rounded-md border border-border bg-surface p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-foreground">{s.topic ?? "(untitled)"}</p>
                  <p className="text-xs text-subtle">{fmt(s.start_time)}</p>
                </div>
                <p className="mt-1 text-sm text-muted">
                  {s.requester.name ?? "—"} ↔ {s.partner.name ?? "—"}
                </p>
                <div className="mt-3">
                  <DisputeResolver
                    sessionId={s.id}
                    requester={s.requester}
                    partner={s.partner}
                  />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
