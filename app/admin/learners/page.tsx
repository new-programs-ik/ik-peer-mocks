import Link from "next/link";
import { requireAdmin } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";
import { listLearners } from "@/lib/admin/data";
import { cohortOptions } from "@/lib/admin/cohorts";
import { domainDisplay, DOMAINS } from "@/lib/domains";

export default async function AdminLearners({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; domain?: string; pilot?: string; cohort?: string }>;
}) {
  const { q, page: pageParam, domain, pilot, cohort } = await searchParams;
  const pilotOnly = pilot === "1";
  const ctx = await requireAdmin();
  const page = Math.max(Number.parseInt(pageParam ?? "1", 10) || 1, 1);
  await logAdmin(ctx.learnerId, "view_directory", {
    detail: { q: q ?? null, page, domain: domain ?? null, pilotOnly },
  });

  const [{ rows, total, pageSize, pageCount }, cohorts] = await Promise.all([
    listLearners({ q, page, domain, pilotOnly, cohortId: cohort || undefined }),
    cohortOptions(),
  ]);
  const cohortName = new Map(cohorts.map((c) => [c.id, c.name]));
  const safePage = Math.min(page, pageCount);
  const from = total === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const to = Math.min(safePage * pageSize, total);
  const term = (q ?? "").trim();
  const pageHref = (p: number) =>
    `/admin/learners?${new URLSearchParams({
      ...(term ? { q: term } : {}),
      ...(domain ? { domain } : {}),
      ...(pilotOnly ? { pilot: "1" } : {}),
      ...(cohort ? { cohort } : {}),
      page: String(p),
    }).toString()}`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">Learner directory</h1>
          <p className="mt-1 text-sm text-muted">
            {total.toLocaleString()} learner{total === 1 ? "" : "s"}
            {term ? " match" : ""}
            {total > 0 ? ` · showing ${from.toLocaleString()}–${to.toLocaleString()}` : ""}. Admins see
            real identities, including anonymous-mode learners.
          </p>
        </div>
        <form method="get" data-tour="admin-search" className="flex flex-wrap items-center gap-2">
          {/* New search resets to page 1 (no page field submitted). */}
          <select
            name="domain"
            defaultValue={domain ?? ""}
            aria-label="Domain"
            className="h-9 rounded-md border border-border-strong bg-surface px-2 text-sm text-foreground outline-none focus:border-ring"
          >
            <option value="">All domains</option>
            {DOMAINS.map((dm) => (
              <option key={dm.value} value={dm.value}>
                {dm.label}
              </option>
            ))}
          </select>
          <select
            name="cohort"
            defaultValue={cohort ?? ""}
            aria-label="Cohort"
            className="h-9 rounded-md border border-border-strong bg-surface px-2 text-sm text-foreground outline-none focus:border-ring"
          >
            <option value="">All cohorts</option>
            {cohorts.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1.5 text-sm text-muted">
            <input type="checkbox" name="pilot" value="1" defaultChecked={pilotOnly} className="h-4 w-4" />
            Pilot partners
          </label>
          <input
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search name or email…"
            className="h-9 w-56 rounded-md border border-border-strong bg-surface px-3 text-sm text-foreground outline-none focus:border-ring"
          />
          <button
            type="submit"
            className="h-9 rounded-md bg-foreground px-3 text-sm font-medium text-background hover:opacity-90"
          >
            Search
          </button>
        </form>
      </div>

      <div data-tour="admin-table" className="overflow-x-auto rounded-md border border-border bg-surface">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-subtle">
            <tr>
              <th className="px-4 py-2.5 font-medium">Name</th>
              <th className="px-4 py-2.5 font-medium">Email</th>
              <th className="px-4 py-2.5 font-medium">Domain / role</th>
              <th className="px-4 py-2.5 font-medium">Country · TZ</th>
              <th className="px-4 py-2.5 font-medium">Mode</th>
              <th className="px-4 py-2.5 font-medium">Reliability</th>
              <th className="px-4 py-2.5 font-medium">Sessions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-subtle">
                  No learners match.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} data-tour="admin-row" className="hover:bg-surface-muted">
                  <td className="px-4 py-2.5">
                    <Link href={`/admin/learners/${r.id}`} className="font-medium text-foreground hover:underline">
                      {r.full_name ?? "—"}
                    </Link>
                    {r.is_admin && (
                      <span className="ml-2 rounded-sm bg-foreground/10 px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
                        admin
                      </span>
                    )}
                    {r.suspended && (
                      <span className="ml-2 rounded-sm bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold text-warning">
                        suspended
                      </span>
                    )}
                    {r.pilot_partner && (
                      <span className="ml-2 rounded-sm bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-on-primary">
                        pilot partner
                      </span>
                    )}
                    {r.is_test_account && (
                      <span className="ml-2 rounded-sm bg-surface-muted px-1.5 py-0.5 text-[10px] font-semibold text-subtle">
                        test
                      </span>
                    )}
                    {r.auth_user_id && (
                      <span className="ml-2 rounded-sm bg-conf-high-soft px-1.5 py-0.5 text-[10px] font-semibold text-conf-high">
                        joined
                      </span>
                    )}
                    {r.peer_cohort_id && (
                      <span className="ml-2 rounded-sm bg-primary-soft px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                        {cohortName.get(r.peer_cohort_id) ?? "cohort"}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-muted">{r.email ?? "—"}</td>
                  <td className="px-4 py-2.5 text-muted">
                    {[domainDisplay(r.primary_domain), domainDisplay(r.role_domain)].filter(Boolean).join(" · ") || "—"}
                  </td>
                  <td className="px-4 py-2.5 text-muted">
                    {[r.country, r.timezone].filter(Boolean).join(" · ") || "—"}
                  </td>
                  <td className="px-4 py-2.5 text-muted">
                    {r.participation_mode ?? "—"}
                    <span className="block text-xs text-subtle">{r.consent_status ?? "—"}</span>
                  </td>
                  <td className="px-4 py-2.5 text-muted">{r.tier ?? "New"}</td>
                  <td className="px-4 py-2.5 text-muted">{r.sessions}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {pageCount > 1 && (
        <nav className="flex items-center justify-between gap-3" aria-label="Directory pagination">
          {safePage > 1 ? (
            <Link
              href={pageHref(safePage - 1)}
              className="h-9 rounded-md border border-border-strong bg-surface px-3 text-sm font-medium text-foreground hover:bg-surface-muted inline-flex items-center"
            >
              ← Previous
            </Link>
          ) : (
            <span className="h-9 rounded-md border border-border bg-surface px-3 text-sm text-subtle inline-flex items-center opacity-50">
              ← Previous
            </span>
          )}
          <span className="text-sm text-muted">
            Page {safePage.toLocaleString()} of {pageCount.toLocaleString()}
          </span>
          {safePage < pageCount ? (
            <Link
              href={pageHref(safePage + 1)}
              className="h-9 rounded-md border border-border-strong bg-surface px-3 text-sm font-medium text-foreground hover:bg-surface-muted inline-flex items-center"
            >
              Next →
            </Link>
          ) : (
            <span className="h-9 rounded-md border border-border bg-surface px-3 text-sm text-subtle inline-flex items-center opacity-50">
              Next →
            </span>
          )}
        </nav>
      )}
    </div>
  );
}
