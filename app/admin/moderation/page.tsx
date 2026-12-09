import { requireAdmin } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";
import { getModerationLog } from "@/lib/admin/data";

function fmt(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  } catch {
    return iso;
  }
}

const RESULT_STYLE: Record<string, string> = {
  clean: "bg-conf-high-soft text-conf-high",
  flagged: "bg-danger/10 text-danger",
  failed_open: "bg-conf-fair-soft text-conf-fair",
};

export default async function AdminModeration() {
  const ctx = await requireAdmin();
  await logAdmin(ctx.learnerId, "view_moderation");

  const rows = await getModerationLog(100);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">Moderation log</h1>
        <p className="mt-1 text-sm text-muted">
          Recent content-safety checks. <span className="font-medium text-conf-fair">failed_open</span> = the
          AI check errored and the text was allowed through (review these).
        </p>
      </div>

      <div className="overflow-x-auto rounded-md border border-border bg-surface">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-subtle">
            <tr>
              <th className="px-4 py-2.5 font-medium">When</th>
              <th className="px-4 py-2.5 font-medium">Result</th>
              <th className="px-4 py-2.5 font-medium">Surface</th>
              <th className="px-4 py-2.5 font-medium">Author</th>
              <th className="px-4 py-2.5 font-medium">Categories</th>
              <th className="px-4 py-2.5 font-medium">Excerpt</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-subtle">
                  No moderation events yet.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className="align-top hover:bg-surface-muted">
                  <td className="whitespace-nowrap px-4 py-2.5 text-xs text-subtle">{fmt(r.created_at)}</td>
                  <td className="px-4 py-2.5">
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${RESULT_STYLE[r.result] ?? "bg-surface-muted text-muted"}`}>
                      {r.result}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-muted">{r.surface}</td>
                  <td className="px-4 py-2.5 text-muted">{r.author ?? "—"}</td>
                  <td className="px-4 py-2.5 text-muted">
                    {Array.isArray(r.categories) && r.categories.length ? (r.categories as string[]).join(", ") : "—"}
                  </td>
                  <td className="max-w-[24rem] px-4 py-2.5 text-muted">
                    <span className="line-clamp-2">{r.input_excerpt ?? "—"}</span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-subtle">
        Note: AI token usage is currently logged to the server console by the AI harness, not
        persisted to a table — a database-backed usage view is a Step-2 observability item.
      </p>
    </div>
  );
}
