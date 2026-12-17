import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";
import { getLearnerDetail } from "@/lib/admin/data";
import { LearnerActions, type ScheduledSession } from "./learner-actions";
import { domainDisplay } from "@/lib/domains";
import { reasonLabel, isFlaggedPartner } from "@/lib/partner-quality";
import { PilotPartnerToggle } from "./pilot-partner-toggle";
import { TestAccountToggle } from "./test-account-toggle";
import { adminTime as fmt } from "@/lib/admin/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { cohortOptions } from "@/lib/admin/cohorts";
import { LearnerCohortSelect } from "./learner-cohort-select";

const PROTECTED_EMAIL = "new-programs@interviewkickstart.com";

function str(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (Array.isArray(v)) return v.length ? v.join(", ") : "—";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

export default async function AdminLearnerDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAdmin();

  const d = await getLearnerDetail(id);
  if (!d.learner) notFound();

  // Viewing a learner detail exposes PII (incl. anonymous learners' real
  // identity) — audit it.
  await logAdmin(ctx.learnerId, "view_learner", {
    targetType: "learner",
    targetId: id,
    detail: { pii: true },
  });

  const L = d.learner as Record<string, unknown>;
  const profileRows: Array<[string, unknown]> = [
    ["Email", L.email],
    ["LinkedIn", L.linkedin_url],
    ["Country", L.country],
    ["Timezone", L.timezone],
    ["Participation mode", L.participation_mode],
    ["Consent", `${str(L.consent_status)} (${str(L.consent_version)})`],
    ["Status", L.status],
    ["Admin", L.is_admin ? "yes" : "no"],
    ["Primary domain", domainDisplay(L.primary_domain as string | null) || null],
    ["Role domain", domainDisplay(L.role_domain as string | null) || null],
    ["Seniority / level", L.recent_level],
    ["Total experience (yrs)", L.total_experience_years],
    ["Recent company / title", `${str(L.recent_company)} / ${str(L.recent_title)}`],
    ["Tech stack", L.tech_stack],
    ["Target companies", L.target_companies],
    ["Primary language", L.primary_language],
  ];

  const rel = d.reliability as Record<string, unknown> | null;
  const cohorts = await cohortOptions();
  const cohortName = cohorts.find((c) => c.id === L.peer_cohort_id)?.name ?? null;
  const inviterName = L.invited_by_learner_id
    ? ((
        await createAdminClient()
          .from("learner")
          .select("full_name")
          .eq("id", String(L.invited_by_learner_id))
          .maybeSingle()
      ).data?.full_name as string | null) ?? "—"
    : null;

  return (
    <div className="space-y-6">
      <Link href="/admin/learners" className="text-sm text-muted hover:text-foreground">
        ← Back to learners
      </Link>

      <div data-tour="admin-record">
        <h1 className="flex items-center gap-2 font-display text-2xl font-semibold tracking-tight text-foreground">
          {str(L.full_name)}
          {L.suspended === true && (
            <span className="rounded-sm bg-warning/15 px-2 py-0.5 text-xs font-semibold text-warning">
              suspended
            </span>
          )}
          {L.deleted_at != null && (
            <span className="rounded-sm bg-surface-muted px-2 py-0.5 text-xs font-semibold text-subtle">
              removed
            </span>
          )}
          {L.pilot_partner === true && (
            <span className="rounded-sm bg-primary px-2 py-0.5 text-xs font-semibold text-on-primary">
              pilot partner
            </span>
          )}
          {L.is_test_account === true && (
            <span className="rounded-sm bg-surface-muted px-2 py-0.5 text-xs font-semibold text-subtle">
              test account
            </span>
          )}
        </h1>
        <p className="mt-1 text-sm text-muted">Admin record + intervention actions.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-md border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold text-foreground">Profile</h2>
          <dl className="mt-3 divide-y divide-border text-sm">
            {profileRows.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4 py-2">
                <dt className="text-subtle">{k}</dt>
                <dd className="max-w-[60%] truncate text-right text-foreground">{str(v)}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="rounded-md border border-border bg-surface p-4">
          <h2 className="text-sm font-semibold text-foreground">Reliability</h2>
          {rel ? (
            <dl className="mt-3 divide-y divide-border text-sm">
              {[
                ["Score", rel.score],
                ["Tier", rel.tier],
                ["Completed", rel.completed_count],
                ["No-shows", rel.no_show_count],
                ["Late cancels", rel.late_cancel_count],
                ["Late reschedules", rel.late_reschedule_count],
                ["Late edits", rel.late_edit_count],
                ["Last computed", rel.last_computed_at ? fmt(String(rel.last_computed_at)) : "—"],
              ].map(([k, v]) => (
                <div key={String(k)} className="flex justify-between gap-4 py-2">
                  <dt className="text-subtle">{String(k)}</dt>
                  <dd className="text-right text-foreground">{str(v)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-3 text-sm text-subtle">No reliability record yet (treated as “New”).</p>
          )}
        </section>
      </div>

      <section className="rounded-md border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Peer cohort</h2>
        <dl className="mt-3 divide-y divide-border text-sm">
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-subtle">Cohort</dt>
            <dd className="text-right text-foreground">{cohortName ?? "None"}</dd>
          </div>
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-subtle">Joined</dt>
            <dd className="text-right text-foreground">
              {L.peer_cohort_joined_at ? fmt(String(L.peer_cohort_joined_at)) : "—"}
            </dd>
          </div>
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-subtle">Invited by</dt>
            <dd className="text-right text-foreground">{inviterName ?? "—"}</dd>
          </div>
        </dl>
        <div className="mt-3">
          <LearnerCohortSelect learnerId={id} current={(L.peer_cohort_id as string | null) ?? null} options={cohorts} />
        </div>
      </section>

      {/* Test account: sandbox flag (0034) */}
      <section data-tour="admin-test" className="rounded-md border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Test account</h2>
        <p className="mt-1 text-xs text-muted">
          For staff and test sign-ins. A test account only sees, and is only seen by, other test accounts: in
          suggestions, on Browse, and for invitations and raised hands. Ordinary learners never see it.
        </p>
        <div className="mt-3">
          <TestAccountToggle learnerId={id} on={L.is_test_account === true} />
        </div>
      </section>

      {/* Practice partner: pilot-partner flag + private partner checks about them */}
      <section data-tour="admin-partner" className="rounded-md border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Practice partner</h2>
        <p className="mt-1 text-xs text-muted">
          Pilot partners are picked by IK and shown first (with a badge) in suggestions for requests in their
          domain, up to 3 per batch. Partner checks are private answers from people who practised with them.
        </p>
        <div className="mt-3">
          <PilotPartnerToggle learnerId={id} on={L.pilot_partner === true} />
          {L.pilot_partner === true && L.pilot_partner_at != null && (
            <p className="mt-2 text-xs text-subtle">Pilot partner since {fmt(String(L.pilot_partner_at))}.</p>
          )}
        </div>
        <dl className="mt-4 divide-y divide-border text-sm">
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-subtle">Partner checks</dt>
            <dd className="text-right text-foreground">
              {d.partnerChecks.useful} useful · {d.partnerChecks.notUseful} not useful
              {isFlaggedPartner(d.partnerChecks.useful, d.partnerChecks.notUseful) && (
                <span className="ml-2 rounded-sm bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold text-warning">
                  flagged
                </span>
              )}
            </dd>
          </div>
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-subtle">Reasons given</dt>
            <dd className="max-w-[60%] text-right text-foreground">
              {Object.keys(d.partnerChecks.reasons).length === 0
                ? "—"
                : Object.entries(d.partnerChecks.reasons)
                    .map(([r, n]) => `${reasonLabel(r)} (${n})`)
                    .join(", ")}
            </dd>
          </div>
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-subtle">Asked not to be matched again</dt>
            <dd className="text-right text-foreground">{d.partnerChecks.dontMatchAgain}</dd>
          </div>
        </dl>
      </section>

      <DetailList title={`Requests (${d.requests.length})`}>
        {d.requests.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="truncate text-foreground">{r.topic ?? "(untitled)"}</span>
            <span className="shrink-0 text-xs text-subtle">{r.status} · {fmt(r.created_at)}</span>
          </li>
        ))}
      </DetailList>

      <DetailList title={`Sessions (${d.sessions.length})`}>
        {d.sessions.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
            <span className="truncate text-foreground">with {s.other ?? "—"} · {s.topic ?? "—"}</span>
            <span className="shrink-0 text-xs text-subtle">{s.status} · {fmt(s.start_time)}</span>
          </li>
        ))}
      </DetailList>

      <div className="grid gap-6 lg:grid-cols-2">
        <DetailList title={`Feedback received (${d.feedbackReceived.length})`}>
          {d.feedbackReceived.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="text-foreground">from {f.from ?? "—"}</span>
              <span className="shrink-0 text-xs text-subtle">★ {f.rating ?? "—"} · {fmt(f.created_at)}</span>
            </li>
          ))}
        </DetailList>
        <DetailList title={`Feedback given (${d.feedbackGiven.length})`}>
          {d.feedbackGiven.map((f) => (
            <li key={f.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="text-foreground">to {f.to ?? "—"}</span>
              <span className="shrink-0 text-xs text-subtle">★ {f.rating ?? "—"} · {fmt(f.created_at)}</span>
            </li>
          ))}
        </DetailList>
      </div>

      {/* Intervention actions */}
      <section data-tour="admin-actions" className="border-t border-border pt-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-subtle">Admin actions</h2>
        <div className="mt-3">
          <LearnerActions
            learnerId={id}
            name={str(L.full_name)}
            suspended={L.suspended === true}
            protectedTarget={String(L.email ?? "").trim().toLowerCase() === PROTECTED_EMAIL}
            isSelf={id === ctx.learnerId}
            scheduledSessions={
              d.sessions
                .filter((s) => s.status === "scheduled")
                .map((s) => ({ id: s.id, other: s.other, start_time: s.start_time })) as ScheduledSession[]
            }
          />
        </div>
      </section>
    </div>
  );
}

function DetailList({ title, children }: { title: string; children: React.ReactNode }) {
  const items = Array.isArray(children) ? children : [children];
  return (
    <section className="rounded-md border border-border bg-surface p-4">
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      <ul className="mt-2 divide-y divide-border">
        {items.length === 0 ? <li className="py-2 text-sm text-subtle">None.</li> : children}
      </ul>
    </section>
  );
}
