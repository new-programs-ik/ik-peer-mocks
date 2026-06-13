import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { MatchesBrowser } from "./matches-browser";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import type { RequestTab } from "./types";

export default async function MatchesPage({
  searchParams,
}: {
  searchParams: Promise<{ request?: string }>;
}) {
  const { request } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: learners } = await supabase.from("learner").select("id");
  if (!learners || learners.length === 0) redirect("/onboarding");

  // The learner's own OPEN requests (own-row RLS). Cheap query — matching runs
  // on demand per request inside the browser.
  const { data: reqs } = await supabase
    .from("request")
    .select("id, topic, role_domain, level, interview_types")
    .eq("status", "open")
    .order("created_at", { ascending: false });
  const requests = (reqs as RequestTab[] | null) ?? [];

  return (
    <main className="mx-auto w-full max-w-3xl px-5 py-10 sm:py-14">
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
        Suggested matches
      </h1>
      <p className="mt-1 text-sm text-muted">
        Pick a request to see peers we suggest practicing with.
      </p>

      {requests.length === 0 ? (
        <Card className="mt-6 text-center">
          <h2 className="text-base font-semibold text-foreground">No open requests</h2>
          <p className="mt-2 text-sm text-muted">
            Post a mock-interview request and we&apos;ll suggest peers to practice with.
          </p>
          <div className="mt-6 flex justify-center">
            <Link href="/request/new" className={buttonClasses("primary", "sm")}>
              Request a mock
            </Link>
          </div>
        </Card>
      ) : (
        <MatchesBrowser requests={requests} initialId={request} />
      )}
    </main>
  );
}
