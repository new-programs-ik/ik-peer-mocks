import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { buttonClasses } from "@/components/ui/button";
import { DateBlock } from "@/components/ui/date-block";
import { GrowLink } from "@/components/motion/grow";
import { GROW_MOCK_PAGE } from "@/lib/motion";
import { PageContainer, PageHeader, TabRow, EmptyState, type TabItem } from "@/components/ui/page";
import { friendlyTz } from "../request/timezone";
import { formatRange, sessionEndIso } from "../request/availability";
import { defaultMocksTab, parseMocksTab } from "@/lib/mocks-tabs";
import { countToAnswer, readMockProposals } from "@/lib/mock-proposals";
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

export default async function MocksPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: learners } = await supabase.from("learner").select("id, timezone");
  if (!learners || learners.length === 0) redirect("/onboarding");
  const tz = ((learners[0].timezone as string | null) || "UTC") as string;

  // Load every section's data (cheap RPCs; tabs switch via the URL).
  const [pInv, pHr, pSess, pRecon, pComp, pCanc, proposals] = await Promise.all([
    supabase.rpc("get_my_pending_invitations"),
    supabase.rpc("get_my_incoming_handraises"),
    supabase.rpc("get_my_sessions"),
    supabase.rpc("get_my_reconfirm_sessions"),
    supabase.rpc("get_my_completed_sessions"),
    supabase.rpc("get_my_cancelled_sessions"),
    // New times proposed on my booked mocks (who proposed decides who answers).
    readMockProposals(supabase, learners[0].id as string),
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

  // The tab named in the link; otherwise the first one where something is
  // waiting for the person (it used to be Invitations, even when empty).
  const active =
    parseMocksTab(tab) ??
    defaultMocksTab({
      invitations: invitesCount,
      toAnswer: reconfirm.length + countToAnswer(proposals),
      upcoming: upcomingCount,
      scorecardsOwed: feedbackOwed,
    });

  const tabs: TabItem[] = [
    { key: "invitations", label: "Invitations", count: invitesCount, tour: "mocks-tab-invitations" },
    { key: "upcoming", label: "Upcoming", count: upcomingCount, tour: "mocks-tab-upcoming" },
    { key: "past", label: "Past", count: feedbackOwed, tour: "mocks-tab-past" },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="My Mocks"
        description={`Invitations, upcoming mocks and history (times in ${friendlyTz(tz)}).`}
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
                    Peers who raised a hand on one of your requests. Confirm the time they proposed, or decline.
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
                The times on the request changed. Pick a new time to keep your mock, or decline.
              </p>
              <ReconfirmList items={reconfirm} tz={tz} />
            </div>
          )}

          {sessions.length === 0 && reconfirm.length === 0 ? (
            <EmptyState
              title="No upcoming mocks"
              description="Once you confirm an invitation (or someone accepts yours), your booked mocks appear here."
              action={
                <Link href="/requests" className={buttonClasses("secondary", "sm")}>
                  View your requests
                </Link>
              }
            />
          ) : (
            <ul className="stagger divide-y divide-border border-y border-border">
              {sessions.map((s, idx) => {
                const proposal = proposals[s.session_id];
                const newTime = proposal?.proposedStart
                  ? `: ${formatRange(proposal.proposedStart, sessionEndIso(proposal.proposedStart), tz)}`
                  : "";
                return (
                <li
                  key={s.session_id}
                  data-grow-from
                  data-tour="mocks-booked"
                  style={{ "--i": idx } as React.CSSProperties}
                  className="py-4"
                >
                  <div className="flex items-start gap-5 px-1">
                    <DateBlock iso={s.start_time} tz={tz} />
                    <div className="min-w-0 flex-1">
                      <GrowLink
                        growKey={GROW_MOCK_PAGE}
                        href={`/sessions/${s.session_id}`}
                        className="block truncate font-semibold text-foreground hover:text-primary"
                      >
                        {s.topic ?? "Mock interview"}
                      </GrowLink>
                      <p className="mt-0.5 text-sm text-muted">
                        with {s.other_name ?? "your partner"} · {formatRange(s.start_time, s.end_time, tz)}
                      </p>
                      {/* A new time waiting for an answer: say whose move it is. */}
                      {proposal &&
                        (proposal.byMe ? (
                          <p className="mt-2 text-sm text-muted">
                            You proposed a new time{newTime}. Waiting for {s.other_name ?? "your partner"} to answer.
                          </p>
                        ) : (
                          <p className="mt-2 text-sm font-medium text-conf-fair">
                            {s.other_name ?? "Your partner"} proposed a new time{newTime}.{" "}
                            <GrowLink
                              growKey={GROW_MOCK_PAGE}
                              href={`/sessions/${s.session_id}`}
                              className="text-primary hover:underline"
                            >
                              Answer it
                            </GrowLink>
                          </p>
                        ))}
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
                        <GrowLink
                          growKey={GROW_MOCK_PAGE}
                          href={`/sessions/${s.session_id}`}
                          className={buttonClasses("secondary", "sm")}
                        >
                          Details
                        </GrowLink>
                        <CancelSession sessionId={s.session_id} />
                      </div>
                    </div>
                  </div>
                </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {active === "past" && (
        <section className="mt-6">
          {completed.length === 0 && cancelled.length === 0 ? (
            <EmptyState
              title="Nothing here yet"
              description="Finished and cancelled mocks, and any scorecard you still owe, appear here."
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
                          <GrowLink
                            growKey={GROW_MOCK_PAGE}
                            data-grow-from
                            data-tour="mocks-finished"
                            href={`/sessions/${c.session_id}`}
                            className="group flex items-center gap-5 px-1 py-4 transition-colors hover:bg-surface-muted"
                          >
                            <DateBlock iso={c.start_time} tz={tz} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold text-foreground">
                                {c.topic ?? "Mock interview"}
                              </span>
                              <span className="block truncate text-sm text-muted">
                                with {c.other_name ?? "your partner"}
                                {c.i_left_feedback ? " · you left a scorecard" : ""}
                                {c.feedback_for_me_exists ? " · scorecard for you" : ""}
                              </span>
                            </span>
                            {c.status === "no_show" && (
                              <span className="rounded-sm bg-surface-muted px-2 py-0.5 text-xs font-semibold text-muted">
                                No-show
                              </span>
                            )}
                            {awaiting ? (
                              <span className="rounded-sm bg-hero px-2 py-0.5 text-xs font-semibold text-on-hero">
                                Leave a scorecard
                              </span>
                            ) : (
                              <span className="text-subtle transition-transform group-hover:translate-x-1" aria-hidden="true">
                                →
                              </span>
                            )}
                          </GrowLink>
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
                            {c.topic ?? "Mock interview"} · with {c.other_name ?? "your partner"}
                          </p>
                          <p className="mt-0.5 text-xs text-subtle">
                            {c.cancelled_by_me ? "You cancelled" : `${c.other_name ?? "Your partner"} cancelled`}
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
