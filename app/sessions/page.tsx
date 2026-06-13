import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { friendlyTz } from "../request/timezone";
import { formatRange } from "../request/availability";

type SessionRow = {
  session_id: string;
  topic: string | null;
  start_time: string;
  end_time: string;
  status: string;
  other_name: string | null;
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

  // SECURITY DEFINER read: the caller's scheduled sessions with the other name.
  const { data } = await supabase.rpc("get_my_sessions");
  const sessions = (data as SessionRow[] | null) ?? [];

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

      {sessions.length === 0 ? (
        <Card className="mt-6 text-center">
          <h2 className="text-base font-semibold text-foreground">No sessions yet</h2>
          <p className="mt-2 text-sm text-muted">
            Once you confirm an invitation (or someone accepts yours), your scheduled
            sessions appear here.
          </p>
          <div className="mt-6 flex justify-center">
            <Link href="/matches" className={buttonClasses("secondary", "sm")}>
              See suggested matches
            </Link>
          </div>
        </Card>
      ) : (
        <ul className="mt-6 space-y-4">
          {sessions.map((s) => (
            <li key={s.session_id}>
              <Card>
                <h3 className="text-base font-semibold text-foreground">
                  With {s.other_name ?? "your peer"}
                </h3>
                <p className="mt-1 text-sm text-muted">{formatRange(s.start_time, s.end_time, tz)}</p>
                {s.topic && <p className="mt-2 text-sm text-foreground">Topic: {s.topic}</p>}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
