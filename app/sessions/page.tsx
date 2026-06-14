import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { friendlyTz } from "../request/timezone";
import { formatRange } from "../request/availability";
import { CancelSession } from "./cancel-session";
import { ReconfirmList, type ReconfirmItem } from "./reconfirm-session";

type SessionRow = {
  session_id: string;
  topic: string | null;
  start_time: string;
  end_time: string;
  status: string;
  meet_link: string | null;
  other_name: string | null;
};

type CancelledRow = SessionRow & {
  cancel_reason: string | null;
  cancelled_by_me: boolean;
};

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

export default async function SessionsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: learners } = await supabase.from("learner").select("id, timezone");
  if (!learners || learners.length === 0) redirect("/onboarding");
  const tz = ((learners[0].timezone as string | null) || "UTC") as string;

  const { data: scheduledData } = await supabase.rpc("get_my_sessions");
  const sessions = (scheduledData as SessionRow[] | null) ?? [];

  const { data: cancelledData } = await supabase.rpc("get_my_cancelled_sessions");
  const cancelled = (cancelledData as CancelledRow[] | null) ?? [];

  const { data: reconfirmData } = await supabase.rpc("get_my_reconfirm_sessions");
  const reconfirm = (reconfirmData as ReconfirmItem[] | null) ?? [];

  const { data: completedData } = await supabase.rpc("get_my_completed_sessions");
  const completed = (completedData as CompletedRow[] | null) ?? [];

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 sm:py-14">
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 text-sm text-subtle transition-colors hover:text-foreground"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M12.79 5.23a.75.75 0 0 1 0 1.06L9.06 10l3.73 3.71a.75.75 0 1 1-1.06 1.06l-4.25-4.24a.75.75 0 0 1 0-1.06l4.25-4.24a.75.75 0 0 1 1.06 0Z"
            clipRule="evenodd"
          />
        </svg>
        Back to dashboard
      </Link>

      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
        Your sessions
      </h1>
      <p className="mt-1 text-sm text-muted">
        Scheduled mock interviews (times shown in {friendlyTz(tz)}).
      </p>

      {reconfirm.length > 0 && (
        <section className="mt-6">
          <h2 className="text-sm font-semibold text-conf-fair">Action needed: reconfirm</h2>
          <p className="mt-1 text-xs text-muted">
            The requester changed the times — pick a new slot to keep your session, or decline.
          </p>
          <ReconfirmList items={reconfirm} tz={tz} />
        </section>
      )}

      {sessions.length === 0 ? (
        <Card className="mt-6 text-center">
          <h2 className="text-base font-semibold text-foreground">No sessions yet</h2>
          <p className="mt-2 text-sm text-muted">
            Once you confirm an invitation (or someone accepts yours), your scheduled
            sessions appear here.
          </p>
          <div className="mt-6 flex justify-center">
            <Link href="/requests" className={buttonClasses("secondary", "sm")}>
              View your requests
            </Link>
          </div>
        </Card>
      ) : (
        <ul className="mt-6 space-y-4">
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

      {completed.length > 0 && (
        <section className="mt-12">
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
        </section>
      )}

      {cancelled.length > 0 && (
        <section className="mt-12">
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
        </section>
      )}
    </main>
  );
}
