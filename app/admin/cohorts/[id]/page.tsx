import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";
import { cohortOptions, getCohortDetail } from "@/lib/admin/cohorts";
import { LearnerCohortSelect } from "../../learners/[id]/learner-cohort-select";
import { adminTime as fmt } from "@/lib/admin/format";
import { appUrl, buildJoinUrl } from "@/lib/cohorts";
import { CohortLinkControls } from "./cohort-link-controls";
import { CohortSettings } from "./cohort-settings";

export default async function AdminCohortDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAdmin();
  const [d, cohorts] = await Promise.all([getCohortDetail(id), cohortOptions()]);
  if (!d) notFound();
  // Lists members' names + emails — audit it like other identity views.
  await logAdmin(ctx.learnerId, "view_cohorts", { targetType: "peer_cohort", targetId: id, detail: { pii: true } });
  const link = buildJoinUrl(appUrl(), d.cohort.join_code);

  return (
    <div className="space-y-6">
      <Link href="/admin/cohorts" className="text-sm text-muted hover:text-foreground">
        ← Back to cohorts
      </Link>
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">{d.cohort.name}</h1>
        <p className="mt-1 text-sm text-muted">
          {d.cohort.members} members · {d.cohort.completedMocks} mocks completed · {d.cohort.invitesSent} emailed invites ·
          created {fmt(d.cohort.created_at)}
        </p>
      </div>

      <section data-tour="admin-cohort-link" className="rounded-md border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Join link</h2>
        <CohortLinkControls cohortId={id} link={link} active={d.cohort.link_active} />
      </section>

      <section data-tour="admin-cohort-settings" className="rounded-md border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Cohort settings</h2>
        <CohortSettings cohortId={id} name={d.cohort.name} members={d.cohort.members} />
      </section>

      <section data-tour="admin-cohort-members" className="overflow-x-auto rounded-md border border-border bg-surface">
        <h2 className="px-4 pt-4 text-sm font-semibold text-foreground">Members ({d.members.length})</h2>
        <table className="mt-2 w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-subtle">
            <tr>
              <th className="px-4 py-2.5 font-medium">Name</th>
              <th className="px-4 py-2.5 font-medium">Email</th>
              <th className="px-4 py-2.5 font-medium">Invited by</th>
              <th className="px-4 py-2.5 font-medium">Joined</th>
              <th className="px-4 py-2.5 font-medium">Mocks done</th>
              <th className="px-4 py-2.5 font-medium">Move to</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {d.members.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-subtle">
                  No members yet — share the join link.
                </td>
              </tr>
            ) : (
              d.members.map((m) => (
                <tr key={m.id} className="hover:bg-surface-muted">
                  <td className="px-4 py-2.5">
                    <Link href={`/admin/learners/${m.id}`} className="font-medium text-foreground hover:underline">
                      {m.full_name ?? "—"}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 text-muted">{m.email ?? "—"}</td>
                  <td className="px-4 py-2.5 text-muted">{m.invited_by ?? "—"}</td>
                  <td className="px-4 py-2.5 text-muted">{m.joined_at ? fmt(m.joined_at) : "—"}</td>
                  <td className="px-4 py-2.5 text-muted">{m.mocks_done}</td>
                  <td className="px-4 py-2.5">
                    <LearnerCohortSelect learnerId={m.id} current={id} options={cohorts} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
