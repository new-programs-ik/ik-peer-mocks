import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { ConsentChoices } from "./consent-choices";

// First-login / first-action consent gate. If the learner has already agreed and
// is participating, there's nothing to do here.
export default async function ConsentPage() {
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
    redirect("/dashboard");
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 sm:py-14">
      <ConsentChoices launchNoticeSeen={!!me.launch_notice_seen} />
    </main>
  );
}
