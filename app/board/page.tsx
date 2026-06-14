import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { BoardList, type BoardRequest, type BusyInterval } from "./board-list";

type SessionRow = { start_time: string; end_time: string };

export default async function BoardPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: learners } = await supabase.from("learner").select("id, timezone");
  if (!learners || learners.length === 0) redirect("/onboarding");
  const tz = ((learners[0].timezone as string | null) || "UTC") as string;

  // Ownership-safe board feed (eligible open requests from other learners).
  const { data: boardData } = await supabase.rpc("get_open_board");
  const requests = (boardData as BoardRequest[] | null) ?? [];

  // The viewer's scheduled sessions -> busy intervals for the overlap pre-check.
  const { data: sessData } = await supabase.rpc("get_my_sessions");
  const busy: BusyInterval[] = ((sessData as SessionRow[] | null) ?? []).map((s) => ({
    start: s.start_time,
    end: s.end_time,
  }));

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
        Open requests
      </h1>
      <p className="mt-1 text-sm text-muted">
        Browse peers&apos; open requests and raise a hand by proposing one of their times.
      </p>

      {requests.length === 0 ? (
        <Card className="mt-6 text-center">
          <h2 className="text-base font-semibold text-foreground">No open requests right now</h2>
          <p className="mt-2 text-sm text-muted">
            There are no eligible open requests for you at the moment. Check back later, or post
            your own request.
          </p>
          <div className="mt-6 flex justify-center">
            <Link href="/request/new" className={buttonClasses("secondary", "sm")}>
              Request a mock
            </Link>
          </div>
        </Card>
      ) : (
        <BoardList requests={requests} tz={tz} busy={busy} />
      )}
    </main>
  );
}
