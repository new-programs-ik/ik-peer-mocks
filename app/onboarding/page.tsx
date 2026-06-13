import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import OnboardingForm, { type Learner } from "./onboarding-form";

// Protected onboarding page. A signed-in, claimed learner reviews, edits, and
// confirms the profile we pre-filled from the onboarding export.
export default async function Onboarding() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/");
  }

  // Own-row SELECT policy returns only this account's learner row (if claimed).
  const { data: learners } = await supabase
    .from("learner")
    .select(
      "id, email, cohort, status, full_name, country, timezone, primary_language, language_skill, total_experience_years, primary_domain, primary_domain_years, secondary_domain, role_domain, wants_switch, target_domain, recent_company, recent_title, recent_level, target_companies, tech_stack, education",
    );

  const learner = (learners?.[0] as Learner | undefined) ?? null;

  return (
    <main className="flex flex-1 flex-col items-center px-6 py-16">
      {learner ? (
        <>
          <div className="w-full max-w-lg">
            <h1 className="text-2xl font-semibold tracking-tight">
              Review &amp; confirm your profile
            </h1>
            <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
              We pre-filled this from your onboarding details. Check it over, fix
              anything that&apos;s off, and confirm.
            </p>
          </div>
          <div className="mt-8 w-full max-w-lg">
            <OnboardingForm learner={learner} />
          </div>
        </>
      ) : (
        <section className="w-full max-w-md text-center">
          <h1 className="text-2xl font-semibold tracking-tight">
            Signed in as {user.email}
          </h1>
          <p className="mt-4 text-gray-600 dark:text-gray-300">
            We don&apos;t have an onboarding record for this email yet — please
            contact your program team.
          </p>
          <a
            href="/dashboard"
            className="mt-6 inline-block text-sm text-gray-500 hover:underline dark:text-gray-400"
          >
            Back to dashboard
          </a>
        </section>
      )}
    </main>
  );
}
