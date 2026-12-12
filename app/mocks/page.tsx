import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { buttonClasses } from "@/components/ui/button";
import { DateBlock } from "@/components/ui/date-block";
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

  // If any section could not be read, say so (the error page offers "Try again")
  // instead of showing "nothing here", which reads as "your mock is gone".
  const unread = [pInv, pHr, pSess, pRecon, pComp, pCanc].find((r) => r.error);
  if (unread?.error) throw new Error(`Could not load My Mocks: ${unread.error.message}`);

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
                  <h2 className="font-display text-lg font-semibold text-foreground">Raised a hand on your request</h2>
                  <p className="mt-1 text-sm text-muted">
                    Peers who volunteered for one of your requests — confirm their proposed time or decline.
                  </p>
                  <HandraisesList items={handraises} tz={tz} />
                </div>
              )}
              {invitations.length > 0 && (
                <div>
                  <h2 className="font-display text-lg font-semibold text-foreground">You were invited</h2>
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
              <h2 className="font-display text-lg font-semibold text-foreground">Action needed: reconfirm</h2>
              <p className="mt-1 text-sm text-muted">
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
            <ul className="stagger divide-y divide-border border-y border-border">
              {sessions.map((s, idx) => (
                <li key={s.session_id} style={{ "--i": idx } as React.CSSProperties} className="py-4">
                  <div className="flex items-start gap-5 px-1">
                    <DateBlock iso={s.start_time} tz={tz} />
                    <div className="min-w-0 flex-1">
                      <Link
                        href={`/sessions/${s.session_id}`}
                        className="block truncate font-semibold text-foreground hover:text-primary"
                      >
                        {s.topic ?? "Mock interview"}
                      </Link>
                      <p className="mt-0.5 text-sm text-muted">
                        with {s.other_name ?? "your peer"} · {formatRange(s.start_time, s.end_time, tz)}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        {s.meet_link && (
                          <a
                            href={s.meet_link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={buttonClasses("primary", "sm")}
                          >
                            Join Meet
                          </a>
                        )}
                        <Link href={`/sessions/${s.session_id}`} className={buttonClasses("secondary", "sm")}>
                          Details
                        </Link>
                        <CancelSession sessionId={s.session_id} />
                      </div>
                    </div>
                  </div>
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
                  <h2 className="font-display text-lg font-semibold text-foreground">Completed</h2>
                  <ul className="mt-3 divide-y divide-border border-y border-border">
                    {completed.map((c) => {
                      const awaiting = c.status === "completed" && !c.i_left_feedback;
                      return (
                        <li key={c.session_id}>
                          <Link
                            href={`/sessions/${c.session_id}`}
                            className="group flex items-center gap-5 px-1 py-4 transition-colors hover:bg-surface-muted"
                          >
                            <DateBlock iso={c.start_time} tz={tz} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold text-foreground">
                                {c.topic ?? "Mock interview"}
                              </span>
                              <span className="block truncate text-sm text-muted">
                                with {c.other_name ?? "your peer"}
                                {c.i_left_feedback ? " · you left feedback" : ""}
                                {c.feedback_for_me_exists ? " · feedback for you" : ""}
                              </span>
                            </span>
                            {c.status === "no_show" && (
                              <span className="rounded-sm bg-surface-muted px-2 py-0.5 text-xs font-semibold text-muted">
                                No-show
                              </span>
                            )}
                            {awaiting ? (
                              <span className="rounded-sm bg-hero px-2 py-0.5 text-xs font-semibold text-on-hero">
                                Leave feedback
                              </span>
                            ) : (
                              <span className="text-subtle transition-transform group-hover:translate-x-1" aria-hidden="true">
                                →
                              </span>
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {cancelled.length > 0 && (
                <div>
                  <h2 className="font-display text-lg font-semibold text-foreground">Recently cancelled</h2>
                  <ul className="mt-3 divide-y divide-border border-y border-border">
                    {cancelled.map((c) => (
                      <li key={c.session_id}>
                        <div className="flex items-center gap-5 px-1 py-4">
                          <DateBlock iso={c.start_time} tz={tz} muted />
                          <div className="min-w-0 flex-1">
                          <p className="truncate text-sm text-muted line-through decoration-border-strong">
                            {c.topic ?? "Mock interview"} · with {c.other_name ?? "your peer"}
                          </p>
                          <p className="mt-0.5 text-xs text-subtle">
                            {c.cancelled_by_me ? "You cancelled" : `${c.other_name ?? "Your peer"} cancelled`}
                            {c.cancel_reason ? ` — “${c.cancel_reason}”` : ""}
                          </p>
                          </div>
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
