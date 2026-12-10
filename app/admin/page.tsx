import Link from "next/link";
import { requireAdmin } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";
import { getDashboardData, getRecentActivity, getPartnerOverview } from "@/lib/admin/data";
import { domainDisplay } from "@/lib/domains";

function fmt(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function Stat({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div className="rounded-md border border-border bg-surface px-4 py-3">
      <p className="num text-4xl font-semibold text-foreground">{value}</p>
      <p className="mt-0.5 text-xs font-medium text-subtle">{label}</p>
      {sub && <p className="mt-1 text-xs text-muted">{sub}</p>}
    </div>
  );
}

export default async function AdminDashboard() {
  const ctx = await requireAdmin();
  await logAdmin(ctx.learnerId, "view_dashboard");

  const [d, activity, partners] = await Promise.all([getDashboardData(), getRecentActivity(), getPartnerOverview()]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">Platform overview</h1>
        <p className="mt-1 text-sm text-muted">Monitoring and moderation for the pilot.</p>
      </div>

      {/* Headline counts */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        <Stat
          label="Learners"
          value={d.learners.total}
          sub={`${d.learners.named} named · ${d.learners.anonymous} anon · ${d.learners.none} left`}
        />
        <Stat label="Open requests" value={d.requests.open} sub={`${d.requests.closed} closed · ${d.requests.expired} expired`} />
        <Stat label="Scheduled sessions" value={d.sessions.scheduled} />
        <Stat label="Completed sessions" value={d.sessions.completed} />
        <Stat label="Cancelled" value={d.sessions.cancelled} />
        <Stat label="No-shows" value={d.sessions.no_show} sub={`${d.disputes} disputed`} />
        <Stat label="Pending invites" value={d.pending.invitations} sub={`${d.pending.handraises} hand-raises`} />
        <Stat label="Feedback submitted" value={d.feedback.total} />
      </section>

      {/* Reliability distribution */}
      <section>
        <h2 className="font-display text-lg font-semibold text-foreground">Reliability distribution</h2>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
          {(["Excellent", "Good", "Mixed", "Low", "New"] as const).map((t) => (
            <div key={t} className="rounded-md border border-border bg-surface px-4 py-3 text-center">
              <p className="num text-2xl font-semibold text-foreground">{d.reliability[t]}</p>
              <p className="mt-0.5 text-xs text-subtle">{t}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Practice partners: pilot-partner coverage + people flagged by private partner checks */}
      <section>
        <h2 className="font-display text-lg font-semibold text-foreground">Practice partners</h2>
        <p className="mt-1 text-sm text-muted">
          {partners.pilotTotal} pilot partner{partners.pilotTotal === 1 ? "" : "s"} · {partners.checks.total} partner
          check{partners.checks.total === 1 ? "" : "s"} ({partners.checks.notUseful} “not useful”). Pick pilot partners
          from the{" "}
          <Link href="/admin/learners" className="font-medium text-foreground underline underline-offset-2">
            learner directory
          </Link>{" "}
          (filter by domain).
        </p>
        <div className="mt-3 grid gap-6 lg:grid-cols-2">
          <ActivityCard title="Pilot partners by domain">
            {partners.pilotByDomain.length === 0 ? (
              <Empty />
            ) : (
              partners.pilotByDomain.map((p) => (
                <Row key={p.domain} href={`/admin/learners?domain=${encodeURIComponent(p.domain)}&pilot=1`}>
                  <span className="truncate text-foreground">{domainDisplay(p.domain) || p.domain}</span>
                  <span className="shrink-0 text-xs text-subtle">{p.count}</span>
                </Row>
              ))
            )}
          </ActivityCard>
          <ActivityCard title="Flagged by partners (review)">
            {partners.flagged.length === 0 ? (
              <Empty />
            ) : (
              partners.flagged.map((f) => (
                <Row key={f.id} href={`/admin/learners/${f.id}`}>
                  <span className="truncate text-foreground">{f.name ?? "—"}</span>
                  <span className="shrink-0 text-xs text-subtle">
                    {f.notUseful} not useful · {f.useful} useful
                  </span>
                </Row>
              ))
            )}
          </ActivityCard>
        </div>
      </section>

      {/* Recent activity */}
      <section className="grid gap-6 lg:grid-cols-3">
        <ActivityCard title="Recent sessions">
          {activity.sessions.length === 0 ? (
            <Empty />
          ) : (
            activity.sessions.map((s) => (
              <Row key={s.id} href={`/admin/learners`}>
                <span className="truncate text-foreground">
                  {s.requester ?? "—"} ↔ {s.partner ?? "—"}
                </span>
                <span className="shrink-0 text-xs text-subtle">
                  {s.status} · {fmt(s.start_time)}
                </span>
              </Row>
            ))
          )}
        </ActivityCard>

        <ActivityCard title="Recent requests">
          {activity.requests.length === 0 ? (
            <Empty />
          ) : (
            activity.requests.map((r) => (
              <Row key={r.id}>
                <span className="truncate text-foreground">{r.topic ?? "(untitled)"}</span>
                <span className="shrink-0 text-xs text-subtle">
                  {r.requester ?? "—"} · {r.status}
                </span>
              </Row>
            ))
          )}
        </ActivityCard>

        <ActivityCard title="Recent sign-ups">
          {activity.signups.length === 0 ? (
            <Empty />
          ) : (
            activity.signups.map((u) => (
              <Row key={u.id} href={`/admin/learners/${u.id}`}>
                <span className="truncate text-foreground">{u.full_name ?? u.email ?? "—"}</span>
                <span className="shrink-0 text-xs text-subtle">{fmt(u.created_at)}</span>
              </Row>
            ))
          )}
        </ActivityCard>
      </section>
    </div>
  );
}

function ActivityCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    // min-w-0: lets long names truncate instead of widening the page on phones.
    <div className="min-w-0 rounded-md border border-border bg-surface p-4">
      <h3 className="font-display text-base font-semibold text-foreground">{title}</h3>
      <ul className="mt-3 space-y-2 text-sm">{children}</ul>
    </div>
  );
}
function Row({ children, href }: { children: React.ReactNode; href?: string }) {
  const inner = <div className="flex items-center justify-between gap-3">{children}</div>;
  return (
    <li>
      {href ? (
        <Link href={href} className="block rounded-md px-1 py-1 transition-colors hover:bg-surface-muted">
          {inner}
        </Link>
      ) : (
        <div className="px-1 py-1">{inner}</div>
      )}
    </li>
  );
}
function Empty() {
  return <li className="px-1 py-2 text-sm text-subtle">Nothing yet.</li>;
}
