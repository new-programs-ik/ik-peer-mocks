import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { Card } from "@/components/ui/card";
import { Tag } from "@/components/ui/tag";
import { buttonClasses } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { HeroBlock } from "@/components/ui/hero";
import { Countdown } from "@/components/ui/countdown";
import { mockPhase, serverClock } from "@/lib/training-stats";
import { friendlyTz } from "../../request/timezone";
import { formatRange } from "../../request/availability";
import { interviewTypeLabel } from "../../request/interview-types";
import { domainDisplay } from "@/lib/domains";
import { levelLabel } from "../../request/levels";
import { CancelSession } from "../cancel-session";
import { RetryCalendar } from "../retry-calendar";
import { ReconfirmList, type ReconfirmItem } from "../reconfirm-session";
import { ReschedulePanel } from "../reschedule";
import { isUuid } from "@/lib/cohorts";
import { tabForMockStatus } from "@/lib/mocks-tabs";
import { HelpLink } from "@/components/ui/help-link";
import { GrowLink } from "@/components/motion/grow";
import { GROW_MOCKS_LIST } from "@/lib/motion";
import { OutcomeReporter } from "../outcome-reporter";
import { FeedbackForm } from "../feedback-form";
import { ReceivedFeedbackCard, type ReceivedFeedback, type ReceivedScorecard } from "../received-feedback";
import { PartnerCheck } from "../partner-check";

type Slot = { id: string; start_time: string; end_time: string };
type SessionDetail = {
  session_id: string;
  status: string;
  start_time: string;
  end_time: string;
  meet_link: string | null;
  has_event: boolean;
  cancelled_by_me: boolean;
  cancel_reason: string | null;
  reschedule_status: string | null;
  reschedule_proposed_start: string | null;
  reschedule_proposed_by_me: boolean;
  completed_at: string | null;
  outcome_disputed: boolean;
  outcome_note: string | null;
  no_show_is_me: boolean;
  no_show_is_other: boolean;
  outcome_reported: boolean;
  request_id: string;
  topic: string | null;
  role_domain: string | null;
  level: string | null;
  interview_types: string[] | null;
  description: string | null;
  other_name: string | null;
  other_summary: string | null;
  other_timezone: string | null;
  viewer_timezone: string | null;
  current_slot: Slot | null;
  slots: Slot[];
};

type SessionFeedback = {
  status: string;
  can_leave: boolean;
  i_left_feedback: boolean;
  received: ReceivedFeedback | null;
};

const STATUS_LABEL: Record<string, string> = {
  scheduled: "Scheduled",
  needs_reconfirmation: "Needs reconfirmation",
  cancelled: "Cancelled",
  completed: "Completed",
  no_show: "No-show",
};

export default async function SessionDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  // A mistyped or old link is "not found" (the card below). A read that fails
  // is an error (the error page, with "Try again"): showing "not found" then
  // would read as "your mock is gone".
  let d: SessionDetail | null = null;
  let fb: SessionFeedback | null = null;
  if (isUuid(id)) {
    const { data, error } = await supabase.rpc("get_session_detail", { p_session_id: id });
    if (error) throw new Error(`Could not load the mock: ${error.message}`);
    d = (data as SessionDetail | null) ?? null;
  }
  if (d) {
    const { data: fbData, error: fbError } = await supabase.rpc("get_session_feedback", { p_session_id: id });
    if (fbError) throw new Error(`Could not load the mock's feedback: ${fbError.message}`);
    fb = (fbData as SessionFeedback | null) ?? null;
  }
  const serverNow = serverClock();
  // Upcoming, live or ended, by the clock. A mock stays "scheduled" in the
  // database for up to 15 minutes after it ends, so the status alone can't say.
  const phase = d ? mockPhase(new Date(d.start_time).getTime(), new Date(d.end_time).getTime(), serverNow) : "upcoming";
  const ended = phase === "ended";

  // Scorecard for the feedback addressed to me (own-row read under the
  // feedback_select_party policy; null for feedback from before 0027).
  let scorecard: ReceivedScorecard | null = null;
  if (fb?.received) {
    const { data: meRows } = await supabase.from("learner").select("id").limit(1);
    const myId = meRows?.[0]?.id as string | undefined;
    if (myId) {
      const { data: sc } = await supabase
        .from("feedback")
        .select("skill_ratings, hire_signal")
        .eq("session_id", id)
        .eq("recipient_learner_id", myId)
        .maybeSingle();
      scorecard = (sc as ReceivedScorecard | null) ?? null;
    }
  }

  // My private "was this partner useful?" answer, if any (0029; RLS returns
  // only my own row). Asked once the mock is completed.
  let partnerAnswered = false;
  if (d?.status === "completed") {
    const { data: pr } = await supabase
      .from("partner_review")
      .select("useful")
      .eq("session_id", id)
      .maybeSingle();
    partnerAnswered = pr != null;
  }

  return (
    <main className="animate-page mx-auto w-full max-w-3xl px-5 py-8 sm:px-8 sm:py-10">
      <GrowLink
        growKey={GROW_MOCKS_LIST}
        from="[data-mock-top]"
        href={`/mocks?tab=${tabForMockStatus(d?.status)}`}
        className="inline-flex items-center gap-1.5 text-sm text-subtle transition-colors hover:text-foreground"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M12.79 5.23a.75.75 0 0 1 0 1.06L9.06 10l3.73 3.71a.75.75 0 1 1-1.06 1.06l-4.25-4.24a.75.75 0 0 1 0-1.06l4.25-4.24a.75.75 0 0 1 1.06 0Z"
            clipRule="evenodd"
          />
        </svg>
        Back to My Mocks
      </GrowLink>

      {!d ? (
        <Card className="mt-6 text-center">
          <h1 className="text-base font-semibold text-foreground">Mock not found</h1>
          <p className="mt-2 text-sm text-muted">
            This mock doesn&apos;t exist, or you&apos;re not one of the two people in it.
          </p>
        </Card>
      ) : (
        <>
          {/* data-mock-top: the block that "Back to My Mocks" shrinks into the list. */}
          <div data-mock-top className="mt-5">
          {d.status === "scheduled" ? (
            <HeroBlock
              tour={ended ? undefined : "mock-join"}
              eyebrow={ended ? "Ended" : phase === "live" ? "Live now" : "Scheduled"}
              title={d.topic ?? "Mock interview"}
              sub={
                <>
                  with <span className="font-semibold text-on-hero">{d.other_name ?? "your partner"}</span> ·{" "}
                  {formatRange(d.start_time, d.end_time, d.viewer_timezone || "UTC")}
                </>
              }
              actions={
                ended ? (
                  <span className="text-sm font-medium text-hero-muted">
                    This mock&apos;s time has passed. Tell us how it went below.
                  </span>
                ) : d.meet_link ? (
                  <a href={d.meet_link} target="_blank" rel="noopener noreferrer" className={buttonClasses("inverse", "md")}>
                    Join Google Meet
                  </a>
                ) : (
                  <span className="text-sm font-medium text-hero-muted">Meet link isn&apos;t ready yet (see below).</span>
                )
              }
              aside={<Countdown startIso={d.start_time} endIso={d.end_time} serverNow={serverNow} />}
            />
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                {d.topic ?? "Mock interview"}
              </h1>
              <span className="shrink-0 rounded-sm bg-surface-muted px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-muted">
                {STATUS_LABEL[d.status] ?? d.status}
              </span>
            </div>
          )}
          </div>

          <Card className="mt-6" data-tour="mock-partner">
            <div className="flex items-start gap-4">
              <Avatar name={d.other_name} size="lg" />
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Your partner</p>
                <h2 className="mt-0.5 font-display text-xl font-semibold text-foreground">
                  {d.other_name ?? "Your partner"}
                </h2>
                {d.other_summary && <p className="mt-1 text-sm text-muted">{d.other_summary}</p>}
              </div>
            </div>

            <dl className="mt-5 grid gap-4 border-t border-border pt-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-subtle">When (your time)</dt>
                <dd className="mt-1 text-foreground">
                  {formatRange(d.start_time, d.end_time, d.viewer_timezone || "UTC")}
                </dd>
                {d.other_timezone && d.other_timezone !== d.viewer_timezone && (
                  <dd className="text-xs text-subtle">
                    {d.other_name ?? "Your partner"}&apos;s time zone: {friendlyTz(d.other_timezone)}
                  </dd>
                )}
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-subtle">Focus</dt>
                <dd className="mt-1 text-foreground">
                  {[domainDisplay(d.role_domain), levelLabel(d.level)].filter(Boolean).join(" · ") || "—"}
                </dd>
              </div>
            </dl>

            {d.interview_types && d.interview_types.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {d.interview_types.map((t) => (
                  <Tag key={t}>{interviewTypeLabel(t)}</Tag>
                ))}
              </div>
            )}
            {d.description && (
              <p className="mt-3 whitespace-pre-wrap text-sm text-foreground">{d.description}</p>
            )}
          </Card>

          {/* Calendar state (scheduled, no Meet link yet) — Join lives in the hero */}
          {d.status === "scheduled" && !ended && !d.meet_link && (
            <Card className="mt-4">
              <p className="text-sm text-muted">
                The calendar invite isn&apos;t ready yet, so there is no Meet link so far.
              </p>
              <div className="mt-3">
                <RetryCalendar sessionId={d.session_id} />
              </div>
            </Card>
          )}

          {/* A pending reschedule needs a decision — its own card */}
          {d.status === "scheduled" && d.reschedule_status === "proposed" && (
            <div className="mt-4">
              <ReschedulePanel
                sessionId={d.session_id}
                viewerTz={d.viewer_timezone || "UTC"}
                rescheduleStatus={d.reschedule_status}
                proposedStart={d.reschedule_proposed_start}
                proposedByMe={d.reschedule_proposed_by_me}
                otherName={d.other_name}
                windows={[d.current_slot, ...d.slots].filter((s): s is Slot => s !== null)}
                currentStart={d.start_time}
              />
            </div>
          )}

          {/* Change of plans: propose a new time + cancel, together in one box.
              Not once the time has passed: cancelling a mock that already took
              place would only cost reliability. */}
          {d.status === "scheduled" && !ended && (
            <Card className="mt-4" data-tour="mock-plans">
              <p className="font-display text-lg font-semibold text-foreground">Change of plans?</p>
              <p className="mt-0.5 text-xs text-subtle">
                Doing either within 24 hours of the mock counts against your reliability.{" "}
                <HelpLink to="numbers">How reliability works</HelpLink>
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-3">
                {d.reschedule_status !== "proposed" && (
                  <ReschedulePanel
                    bare
                    sessionId={d.session_id}
                    viewerTz={d.viewer_timezone || "UTC"}
                    rescheduleStatus={d.reschedule_status}
                    proposedStart={d.reschedule_proposed_start}
                    proposedByMe={d.reschedule_proposed_by_me}
                    otherName={d.other_name}
                    windows={[d.current_slot, ...d.slots].filter((s): s is Slot => s !== null)}
                    currentStart={d.start_time}
                  />
                )}
                <CancelSession sessionId={d.session_id} />
              </div>
            </Card>
          )}

          {d.status === "needs_reconfirmation" && (
            <div className="mt-4">
              <h2 className="text-sm font-semibold text-conf-fair">Action needed: reconfirm</h2>
              <ReconfirmList
                items={[
                  {
                    session_id: d.session_id,
                    topic: d.topic,
                    other_name: d.other_name,
                    original_start: d.start_time,
                    original_end: d.end_time,
                    slots: d.slots,
                  } satisfies ReconfirmItem,
                ]}
                tz={d.viewer_timezone || "UTC"}
              />
            </div>
          )}

          {d.status === "cancelled" && (
            <Card className="mt-4">
              <p className="text-sm text-muted">
                {d.cancelled_by_me ? "You cancelled this mock." : `${d.other_name ?? "Your partner"} cancelled this mock.`}
                {d.cancel_reason ? ` Reason: “${d.cancel_reason}”` : ""}
              </p>
            </Card>
          )}

          {/* Outcome (past sessions): current state + "How did this go?" prompt */}
          {new Date(d.end_time) < new Date() &&
            (d.status === "scheduled" || d.status === "completed" || d.status === "no_show") && (
              <div className="mt-4 space-y-3">
                {(d.status === "no_show" || d.outcome_reported) && (
                  <Card>
                    <p className="text-sm text-muted">
                      {d.status === "no_show" && d.no_show_is_other
                        ? `${d.other_name ?? "Your partner"} was marked as a no-show.`
                        : d.status === "no_show" && d.no_show_is_me
                          ? "You were marked as a no-show."
                          : d.outcome_disputed
                            ? "Completed — conflicting no-show reports cancelled out (no penalty)."
                            : d.outcome_note
                              ? `Outcome: ${d.outcome_note}`
                              : "Marked as completed."}
                    </p>
                  </Card>
                )}
                <OutcomeReporter
                  sessionId={d.session_id}
                  reported={d.outcome_reported || d.status === "no_show"}
                  peerName={d.other_name}
                />
              </div>
            )}

          {/* Feedback addressed to you */}
          {fb?.received && (
            <div className="mt-4">
              <ReceivedFeedbackCard fb={fb.received} scorecard={scorecard} />
            </div>
          )}

          {/* Leave feedback (completed session, not yet reviewed) */}
          {fb?.can_leave && (
            <div className="mt-4">
              <FeedbackForm sessionId={d.session_id} peerName={d.other_name} interviewTypes={d.interview_types} />
            </div>
          )}

          {/* Already reviewed */}
          {fb && !fb.can_leave && fb.i_left_feedback && (
            <Card className="mt-4">
              <p className="text-sm text-muted">
                Thanks! {d.other_name ?? "Your partner"} can read your scorecard on this mock&apos;s
                page.
              </p>
            </Card>
          )}

          {/* Private partner check (completed, not yet answered) */}
          {d.status === "completed" && !partnerAnswered && (
            <div className="mt-4" data-tour="mock-private">
              <PartnerCheck sessionId={d.session_id} peerName={d.other_name} />
            </div>
          )}
        </>
      )}
    </main>
  );
}
