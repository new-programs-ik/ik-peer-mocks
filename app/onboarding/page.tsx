import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import OnboardingForm, { type Learner } from "./onboarding-form";

const COLUMNS =
  "id, email, cohort, status, full_name, country, timezone, primary_language, language_skill, total_experience_years, primary_domain, primary_domain_years, secondary_domain, role_domain, wants_switch, target_domain, recent_company, recent_title, recent_level, target_companies, tech_stack, education";

// Protected onboarding page. A signed-in learner reviews/edits and confirms
// their profile. If they have no learner row yet (their email isn't in our
// data), we get-or-create one and let them self-register.
export default async function Onboarding() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/");
  }

  // Own-row SELECT policy returns only this account's learner row (if any).
  let { data: learners } = await supabase.from("learner").select(COLUMNS);
  let learner = (learners?.[0] as Learner | undefined) ?? null;
  let mode: "edit" | "create" = "edit";

  // No row yet -> get-or-create one for this account (self-registration).
  if (!learner) {
    const { data: ensured } = await supabase.rpc("ensure_my_learner_row");
    const row = (ensured as { learner_id: string; action: string }[] | null)?.[0];
    if (row) {
      const reread = await supabase.from("learner").select(COLUMNS);
      learner = (reread.data?.[0] as Learner | undefined) ?? null;
      if (row.action === "created") mode = "create";
    }
  }

  // Could not establish a row (rare: no email in token, or the email belongs to
  // a different account). Don't crash — explain and offer a way back.
  if (!learner) {
    return (
      <main className="flex flex-1 flex-col items-center justify-center px-6 py-16">
        <section className="w-full max-w-md text-center">
          <h1 className="text-2xl font-semibold tracking-tight">
            We couldn&apos;t set up your profile
          </h1>
          <p className="mt-4 text-gray-600 dark:text-gray-300">
            Something went wrong linking your account. Please try signing out and
            back in, or contact your program team.
          </p>
          <a
            href="/dashboard"
            className="mt-6 inline-block text-sm text-gray-500 hover:underline dark:text-gray-400"
          >
            Back to dashboard
          </a>
        </section>
      </main>
    );
  }

  const meta = user.user_metadata as { full_name?: string; name?: string } | null;
  const suggestedName = meta?.full_name ?? meta?.name ?? null;

  return (
    <main className="flex flex-1 flex-col items-center px-6 py-16">
      <div className="w-full max-w-lg">
        <h1 className="text-2xl font-semibold tracking-tight">
          {mode === "create"
            ? "Create your profile"
            : "Review & confirm your profile"}
        </h1>
        <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
          {mode === "create"
            ? "Tell us about yourself so peers can match with you. You can update this anytime."
            : "We pre-filled this from your onboarding details. Check it over, fix anything that's off, and confirm."}
        </p>
      </div>
      <div className="mt-8 w-full max-w-lg">
        <OnboardingForm learner={learner} mode={mode} suggestedName={suggestedName} />
      </div>
    </main>
  );
}
