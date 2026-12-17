import Link from "next/link";
import { requireAdmin } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";
import { listCohorts } from "@/lib/admin/cohorts";
import { adminTime as fmt } from "@/lib/admin/format";
import { CreateCohortForm } from "./create-cohort-form";

export default async function AdminCohorts() {
  const ctx = await requireAdmin();
  await logAdmin(ctx.learnerId, "view_cohorts");
  const cohorts = await listCohorts();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">Cohorts</h1>
        <p className="mt-1 text-sm text-muted">
          Each cohort has a join link. Members see their cohort first in suggestions and on Browse, and can invite
          classmates.
        </p>
      </div>

      <div data-tour="admin-cohort-new">
        <CreateCohortForm />
      </div>

      <div data-tour="admin-cohort-list" className="overflow-x-auto rounded-md border border-border bg-surface">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-subtle">
            <tr>
              <th className="px-4 py-2.5 font-medium">Cohort</th>
              <th className="px-4 py-2.5 font-medium">Link</th>
              <th className="px-4 py-2.5 font-medium">Members</th>
              <th className="px-4 py-2.5 font-medium">Mocks completed</th>
              <th className="px-4 py-2.5 font-medium">Emailed invites</th>
              <th className="px-4 py-2.5 font-medium">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {cohorts.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-subtle">
                  No cohorts yet.
                </td>
              </tr>
            ) : (
              cohorts.map((c) => (
                <tr key={c.id} className="hover:bg-surface-muted">
                  <td className="px-4 py-2.5">
                    <Link href={`/admin/cohorts/${c.id}`} className="font-medium text-foreground hover:underline">
                      {c.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 text-muted">{c.link_active ? "On" : "Off"}</td>
                  <td className="px-4 py-2.5 text-muted">{c.members}</td>
                  <td className="px-4 py-2.5 text-muted">{c.completedMocks}</td>
                  <td className="px-4 py-2.5 text-muted">{c.invitesSent}</td>
                  <td className="px-4 py-2.5 text-muted">{fmt(c.created_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
