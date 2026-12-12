import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { SetupBar } from "@/components/nav/setup-bar";
import OnboardingForm, { type Learner } from "./onboarding-form";
import { SetupPending } from "../home/setup-pending";

const COLUMNS =
  "id, email, cohort, status, full_name, country, timezone, linkedin_url, primary_language, language_skill, total_experience_years, primary_domain, primary_domain_years, secondary_domain, role_domain, wants_switch, target_domain, recent_company, recent_title, recent_level, target_companies, tech_stack, education";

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
  const { data: learners } = await supabase.from("learner").select(COLUMNS);
  let learner = (learners?.[0] as Learner | undefined) ?? null;

  // Safety net for a direct visit with no row yet -> resolve-or-create (Home's
  // bootstrap normally does this first). "Email not found" is NOT an error.
  if (!learner) {
    const { data: ensured, error: ensureErr } = await supabase.rpc("ensure_my_learner_row");
    if (ensureErr) {
      console.error("[onboarding] ensure_my_learner_row failed:", ensureErr.message);
    }
    const row = (ensured as { learner_id: string; action: string }[] | null)?.[0];
    if (row) {
      const reread = await supabase.from("learner").select(COLUMNS);
      learner = (reread.data?.[0] as Learner | undefined) ?? null;
    }
  }

  // Could not establish a row — this should only happen on a GENUINE failure
  // (e.g. the DB is unreachable, or the email is already owned by another
  // account), never for a normal new user. Log the real cause; show a friendly
  // screen rather than crashing.
  if (!learner) {
    console.error(
      "[onboarding] could not establish a learner row for",
      user.id,
      user.email ?? "(no email on auth user)",
    );
    // Don't show the scary error during the normal new-user moment — show the
    // brief "setting up…" state, which self-retries (Home's bootstrap creates
    // the row). Reserve a hard error for genuinely repeated failures.
    return (
      <>
        <SetupBar email={user.email} />
        <SetupPending />
      </>
    );
  }

  // "create" for a not-yet-confirmed profile (brand-new or imported-unreviewed),
  // "edit" once they've completed onboarding (status 'active').
  const mode: "edit" | "create" = learner.status === "active" ? "edit" : "create";

  const meta = user.user_metadata as { full_name?: string; name?: string } | null;
  const suggestedName = meta?.full_name ?? meta?.name ?? null;

  return (
    <>
      {/* This screen has no sidebar, so the strip is the way out (sign out). */}
      <SetupBar email={user.email} />
      <main className="flex flex-1 flex-col items-center px-6 py-12 sm:py-16">
      <div className="w-full max-w-lg">
        {mode === "edit" && (
          <Link
            href="/settings"
            className="mb-4 inline-flex items-center gap-1.5 text-sm text-subtle transition-colors hover:text-foreground"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
              <path
                fillRule="evenodd"
                d="M12.79 5.23a.75.75 0 0 1 0 1.06L9.06 10l3.73 3.71a.75.75 0 1 1-1.06 1.06l-4.25-4.24a.75.75 0 0 1 0-1.06l4.25-4.24a.75.75 0 0 1 1.06 0Z"
                clipRule="evenodd"
              />
            </svg>
            Back to Settings
          </Link>
        )}
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">
          {mode === "create"
            ? "Create your profile"
            : "Review & confirm your profile"}
        </h1>
        <p className="mt-2 text-sm text-subtle">
          {mode === "create"
            ? "Tell us about yourself so peers can match with you. You can update this anytime."
            : "We pre-filled this from your onboarding details. Check it over, fix anything that's off, and confirm."}
        </p>
      </div>
      <div className="mt-8 w-full max-w-lg">
        <OnboardingForm learner={learner} mode={mode} suggestedName={suggestedName} />
      </div>
      </main>
    </>
  );
}
