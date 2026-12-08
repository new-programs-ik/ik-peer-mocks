import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { ConsentChoices } from "./consent-choices";

// Where to send the learner after they choose. Only same-site paths are allowed
// ("/request/new"), never another website ("//evil.com", "https://…"), so the
// ?next= link can't be used to bounce people off-site. Plain path characters
// only (no spaces/tabs/backslashes). Default: the dashboard.
const SAFE_NEXT = /^\/(?!\/)[A-Za-z0-9\-._~/?=&%]*$/;
function safeNext(next: string | undefined): string {
  return next && SAFE_NEXT.test(next) ? next : "/dashboard";
}

// First-login / first-action consent gate. If the learner has already agreed and
// is participating, there's nothing to do here.
export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeNext((await searchParams).next);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  // Make sure they have a learner row (claims an imported row or creates one).
  await supabase.rpc("claim_learner_row");
  const { data: learners } = await supabase
    .from("learner")
    .select("id, consent_status, participation_mode, launch_notice_seen");
  const me = learners?.[0] as
    | {
        consent_status: string | null;
        participation_mode: string | null;
        launch_notice_seen: boolean | null;
      }
    | undefined;

  if (!me) redirect("/onboarding");
  if (
    me.consent_status === "agreed" &&
    (me.participation_mode === "named" || me.participation_mode === "anonymous")
  ) {
    redirect(next);
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 sm:py-14">
      <ConsentChoices launchNoticeSeen={!!me.launch_notice_seen} next={next} />
    </main>
  );
}
