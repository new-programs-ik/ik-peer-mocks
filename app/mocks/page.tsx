import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { PageContainer, PageHeader, TabRow, EmptyState, type TabItem } from "@/components/ui/page";
import { friendlyTz } from "../request/timezone";
import { formatRange } from "../request/availability";
import { InvitationsList } from "../invitations/invitations-list";
import { HandraisesList, type IncomingHandraise } from "../invitations/handraises-list";
import type { PendingInvitation } from "../invitations/types";
import { CancelSession } from "../sessions/cancel-session";
import { ReconfirmList, type ReconfirmItem } from "../sessions/reconfirm-session";

type SessionRow = {
  session_id: string;
  topic: string | null;
  start_time: string;
  end_time: string;
  status: string;
  meet_link: string | null;
  other_name: string | null;
};
type CancelledRow = SessionRow & { cancel_reason: string | null; cancelled_by_me: boolean };
type CompletedRow = {
  session_id: string;
  topic: string | null;
  start_time: string;
  end_time: string;
  status: string;
  other_name: string | null;
  i_left_feedback: boolean;
  feedback_for_me_exists: boolean;
};

const TAB_KEYS = ["invitations", "upcoming", "past"] as const;
type TabKey = (typeof TAB_KEYS)[number];

export default async function MocksPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const active: TabKey = (TAB_KEYS as readonly string[]).includes(tab ?? "")
    ? (tab as TabKey)
    : "invitations";

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: learners } = await supabase.from("learner").select("id, timezone");
  if (!learners || learners.length === 0) redirect("/onboarding");
  const tz = ((learners[0].timezone as string | null) || "UTC") as string;

  // Load every section's data (cheap RPCs; tabs switch via the URL).
  const [pInv, pHr, pSess, pRecon, pComp, pCanc] = await Promise.all([
    supabase.rpc("get_my_pending_invitations"),
    supabase.rpc("get_my_incoming_handraises"),
    supabase.rpc("get_my_sessions"),
    supabase.rpc("get_my_reconfirm_sessions"),
    supabase.rpc("get_my_completed_sessions"),
    supabase.rpc("get_my_cancelled_sessions"),
  ]);

  const invitations = (pInv.data as PendingInvitation[] | null) ?? [];
  const handraises = (pHr.data as IncomingHandraise[] | null) ?? [];
  const sessions = (pSess.data as SessionRow[] | null) ?? [];
  const reconfirm = (pRecon.data as ReconfirmItem[] | null) ?? [];
  const completed = (pComp.data as CompletedRow[] | null) ?? [];
  const cancelled = (pCanc.data as CancelledRow[] | null) ?? [];

  const invitesCount = invitations.length + handraises.length;
  const upcomingCount = sessions.length + reconfirm.length;
  const feedbackOwed = completed.filter((c) => c.status === "completed" && !c.i_left_feedback).length;

  const tabs: TabItem[] = [
    { key: "invitations", label: "Invitations", count: invitesCount },
    { key: "upcoming", label: "Upcoming", count: upcomingCount },
    { key: "past", label: "Past", count: feedbackOwed },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="My Mocks"
        description={`Invitations, upcoming sessions, and history (times in ${friendlyTz(tz)}).`}
      />
      <TabRow tabs={tabs} active={active} baseHref="/mocks" />

      {active === "invitations" && (
        <section className="mt-6">
          {invitesCount === 0 ? (
            <EmptyState
              title="No pending invitations"
              description="When a peer invites you — or raises a hand on one of your requests — it shows up here."
              action={
                <Link href="/browse" className={buttonClasses("secondary", "sm")}>
                  Browse open requests
                </Link>
              }
            />
          ) : (
            <div className="space-y-8">
              {handraises.length > 0 && (
                <div>
                  <h2 className="text-sm font-semibold text-conf-high">Raised a hand on your request</h2>
                  <p className="mt-1 text-xs text-muted">
                    Peers who volunteered for one of your requests — confirm their proposed time or decline.
                  </p>
                  <HandraisesList items={handraises} tz={tz} />
                </div>
              )}
              {invitations.length > 0 && (
                <div>
                  <h2 className="text-sm font-semibold text-foreground">You were invited</h2>
                  <InvitationsList invitations={invitations} tz={tz} />
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {active === "upcoming" && (
        <section className="mt-6">
          {reconfirm.length > 0 && (
            <div className="mb-8">
              <h2 className="text-sm font-semibold text-conf-fair">Action needed: reconfirm</h2>
              <p className="mt-1 text-xs text-muted">
                The requester changed the times — pick a new slot to keep your session, or decline.
              </p>
              <ReconfirmList items={reconfirm} tz={tz} />
            </div>
          )}

          {sessions.length === 0 && reconfirm.length === 0 ? (
            <EmptyState
              title="No upcoming sessions"
              description="Once you confirm an invitation (or someone accepts yours), your scheduled sessions appear here."
              action={
                <Link href="/requests" className={buttonClasses("secondary", "sm")}>
                  View your requests
                </Link>
              }
            />
          ) : (
            <ul className="space-y-4">
              {sessions.map((s) => (
                <li key={s.session_id}>
                  <Card>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-base font-semibold text-foreground">
                        With {s.other_name ?? "your peer"}
                      </h3>
                      <Link
                        href={`/sessions/${s.session_id}`}
                        className="shrink-0 text-sm text-primary hover:underline"
                      >
                        Details →
                      </Link>
                    </div>
                    <p className="mt-1 text-sm text-muted">{formatRange(s.start_time, s.end_time, tz)}</p>
                    {s.topic && <p className="mt-2 text-sm text-foreground">Topic: {s.topic}</p>}
                    <div className="mt-3 flex items-center gap-4">
                      {s.meet_link && (
                        <a
                          href={s.meet_link}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sm font-medium text-primary hover:underline"
                        >
                          Join Meet
                        </a>
                      )}
                      <CancelSession sessionId={s.session_id} />
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {active === "past" && (
        <section className="mt-6">
          {completed.length === 0 && cancelled.length === 0 ? (
            <EmptyState
              title="Nothing here yet"
              description="Completed and cancelled sessions — and any feedback you owe — will appear here."
            />
          ) : (
            <div className="space-y-10">
              {completed.length > 0 && (
                <div>
                  <h2 className="text-sm font-semibold text-subtle">Completed sessions</h2>
                  <ul className="mt-3 space-y-3">
                    {completed.map((c) => {
                      const awaiting = c.status === "completed" && !c.i_left_feedback;
                      return (
                        <li key={c.session_id}>
                          <div className="rounded-lg border border-border bg-surface px-4 py-3">
                            <div className="flex items-start justify-between gap-3">
                              <p className="text-sm text-foreground">
                                With {c.other_name ?? "your peer"} ·{" "}
                                <span className="text-muted">{formatRange(c.start_time, c.end_time, tz)}</span>
                              </p>
                              <Link
                                href={`/sessions/${c.session_id}`}
                                className="shrink-0 text-sm text-primary hover:underline"
                              >
                                {awaiting ? "Leave feedback →" : "Details →"}
                              </Link>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
                              {c.status === "no_show" && (
                                <span className="rounded-full bg-surface-muted px-2 py-0.5 font-medium text-subtle">
                                  No-show
                                </span>
                              )}
                              {awaiting && (
                                <span className="rounded-full bg-conf-fair-soft px-2 py-0.5 font-medium text-conf-fair">
                                  Awaiting your feedback
                                </span>
                              )}
                              {c.i_left_feedback && <span className="text-subtle">You left feedback</span>}
                              {c.feedback_for_me_exists && (
                                <span className="text-subtle">· Feedback received for you</span>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {cancelled.length > 0 && (
                <div>
                  <h2 className="text-sm font-semibold text-subtle">Recently cancelled</h2>
                  <ul className="mt-3 space-y-3">
                    {cancelled.map((c) => (
                      <li key={c.session_id}>
                        <div className="rounded-lg border border-border bg-surface-muted px-4 py-3">
                          <p className="text-sm text-foreground">
                            With {c.other_name ?? "your peer"} ·{" "}
                            <span className="text-muted">{formatRange(c.start_time, c.end_time, tz)}</span>
                          </p>
                          <p className="mt-1 text-xs text-subtle">
                            {c.cancelled_by_me ? "You cancelled" : `${c.other_name ?? "Your peer"} cancelled`}
                            {c.cancel_reason ? ` — “${c.cancel_reason}”` : ""}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </PageContainer>
  );
}
