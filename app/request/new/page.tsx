import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { requireConsent } from "@/lib/consent";
import RequestForm from "./request-form";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";

const MAX_OPEN_REQUESTS = 3;

// Protected create-a-request page. Requires a learner row; if none, send the
// user to onboarding (create mode) first.
export default async function NewRequest() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/");
  }

  const { data: learners } = await supabase
    .from("learner")
    .select("id, timezone, primary_domain, role_domain, target_companies, normalized_profile");
  const learner = learners?.[0] ?? null;

  if (!learner) {
    redirect("/onboarding");
  }

  // Consent first: the database refuses a new request until the learner has
  // agreed (trg_request_consent). Check BEFORE showing the form so they never
  // fill it in only to lose it; the consent screen sends them back here after.
  const consent = await requireConsent(supabase);
  if (!consent.ok && consent.reason === "consent_required") {
    redirect("/consent?next=/request/new");
  }

  // Cap: at most 3 OPEN requests at a time (own-row select; the DB trigger is the
  // ultimate backstop). Show a friendly message instead of the form if at limit.
  const { count: openCount } = await supabase
    .from("request")
    .select("id", { count: "exact", head: true })
    .eq("requester_id", learner.id)
    .eq("status", "open");

  if ((openCount ?? 0) >= MAX_OPEN_REQUESTS) {
    return (
      <main className="mx-auto w-full max-w-lg px-6 py-16">
        <Card className="text-center">
          <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
            You&apos;ve reached the limit of {MAX_OPEN_REQUESTS} open requests
          </h1>
          <p className="mt-3 text-sm text-muted">
            You can have up to {MAX_OPEN_REQUESTS} open mock-interview requests at a time.
            Close or delete one — or wait for it to be booked or to expire — to free up a
            slot, then come back to post another.
          </p>
          <div className="mt-6 flex justify-center">
            <Link href="/requests" className={buttonClasses("primary", "sm")}>
              View your requests
            </Link>
          </div>
        </Card>
      </main>
    );
  }

  const np = learner.normalized_profile as { output?: { seniority?: string } } | null;
  const targets = learner.target_companies as string[] | null;

  const prefill = {
    learnerId: learner.id as string,
    timezone: (learner.timezone as string | null) ?? "",
    role_domain: ((learner.primary_domain ?? learner.role_domain) as string | null) ?? "",
    target_company: targets && targets.length > 0 ? String(targets[0]) : "",
    level: np?.output?.seniority ?? "",
  };

  return (
    <main className="flex flex-1 flex-col items-center px-6 py-16">
      <div className="w-full max-w-lg">
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">Request a mock interview</h1>
        <p className="mt-2 text-sm text-subtle">
          Tell us what you want to practice and when you&apos;re available. We&apos;ve
          pre-filled a few things from your profile — adjust anything.
        </p>
      </div>
      <div className="mt-8 w-full max-w-lg">
        <RequestForm prefill={prefill} />
      </div>
    </main>
  );
}
