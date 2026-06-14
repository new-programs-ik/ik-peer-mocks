import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

// Protected page. If there is no signed-in user, bounce to the landing page.
export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<{ updated?: string }>;
}) {
  const { updated } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/");
  }

  // Claim-on-sign-in: link this account to its pre-seeded learner row by email
  // (resolved from the JWT inside the SECURITY DEFINER function). Idempotent —
  // once claimed it does nothing on later loads.
  await supabase.rpc("claim_learner_row");

  // Read this account's learner row. The own-row SELECT policy returns only
  // rows belonging to this account.
  const { data: learners } = await supabase
    .from("learner")
    .select(
      "id, full_name, cohort, primary_domain, total_experience_years, timezone, status, consent_status, participation_mode",
    );

  const profile = learners?.[0] ?? null;
  const needsConsent =
    profile != null &&
    !(
      profile.consent_status === "agreed" &&
      (profile.participation_mode === "named" || profile.participation_mode === "anonymous")
    );

  // How many invitations are waiting for the user (as invitee). RLS limits the
  // invitation table to the caller's own rows.
  let pendingInvites = 0;
  if (profile) {
    const { count } = await supabase
      .from("invitation")
      .select("id", { count: "exact", head: true })
      .eq("invitee_learner_id", profile.id)
      .eq("status", "pending");
    pendingInvites = count ?? 0;
  }

  const ctaLabel =
    profile?.status === "active"
      ? "Update your profile"
      : "Review & confirm your profile";

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-16">
      {updated === "1" && (
        <p className="mb-6 w-full max-w-md rounded-md bg-green-50 px-4 py-3 text-center text-sm text-green-700 dark:bg-green-950 dark:text-green-300">
          Your profile has been confirmed.
        </p>
      )}

      {needsConsent && (
        <div className="mb-6 w-full max-w-md rounded-lg border border-primary/30 bg-primary/5 px-4 py-4 text-center">
          <p className="text-sm font-medium text-foreground">
            Welcome to IK Peer Mocks! Please choose how you&apos;d like to take part.
          </p>
          <p className="mt-1 text-xs text-muted">
            You&apos;ll need to do this before booking or accepting sessions.
          </p>
          <Link
            href="/consent"
            className="mt-3 inline-flex rounded-full bg-foreground px-5 py-2 text-sm font-medium text-background transition-opacity hover:opacity-90"
          >
            Review &amp; choose
          </Link>
        </div>
      )}

      {profile ? (
        <section className="w-full max-w-md">
          <h1 className="text-center text-2xl font-semibold tracking-tight">
            Your profile
          </h1>
          <p className="mt-1 text-center text-sm text-gray-500 dark:text-gray-400">
            {user.email}
          </p>

          <dl className="mt-8 divide-y divide-black/[.08] dark:divide-white/[.12]">
            <Row label="Full name" value={profile.full_name} />
            <Row label="Cohort" value={profile.cohort} />
            <Row label="Primary domain" value={profile.primary_domain} />
            <Row
              label="Total experience (years)"
              value={
                profile.total_experience_years === null
                  ? null
                  : String(profile.total_experience_years)
              }
            />
            <Row label="Timezone" value={profile.timezone} />
            <Row label="Status" value={profile.status} />
          </dl>

          <div className="mt-8 flex flex-col items-center gap-3">
            <Link
              href="/request/new"
              className="rounded-full bg-foreground px-6 py-3 text-sm font-medium text-background transition-opacity hover:opacity-90"
            >
              Request a mock
            </Link>
            <div className="flex gap-4 text-sm">
              <Link href="/requests" className="text-gray-600 hover:underline dark:text-gray-300">
                View my requests
              </Link>
              <Link href="/board" className="text-gray-600 hover:underline dark:text-gray-300">
                Open requests board
              </Link>
              <Link href="/onboarding" className="text-gray-600 hover:underline dark:text-gray-300">
                {ctaLabel}
              </Link>
            </div>
            <div className="flex gap-4 text-sm">
              <Link href="/invitations" className="text-gray-600 hover:underline dark:text-gray-300">
                Invitations
                {pendingInvites > 0 && (
                  <span className="ml-1.5 inline-flex items-center rounded-full bg-conf-high-soft px-1.5 text-xs font-semibold text-conf-high">
                    {pendingInvites}
                  </span>
                )}
              </Link>
              <Link href="/sessions" className="text-gray-600 hover:underline dark:text-gray-300">
                Sessions
              </Link>
              <Link href="/settings" className="text-gray-600 hover:underline dark:text-gray-300">
                Settings
              </Link>
            </div>
          </div>
        </section>
      ) : (
        <section className="w-full max-w-md text-center">
          <h1 className="text-2xl font-semibold tracking-tight">
            Welcome, {user.email}
          </h1>
          <p className="mt-4 text-gray-600 dark:text-gray-300">
            Let&apos;s set up your profile so peers can match with you.
          </p>
          <div className="mt-8">
            <Link
              href="/onboarding"
              className="rounded-full bg-foreground px-6 py-3 text-sm font-medium text-background transition-opacity hover:opacity-90"
            >
              Create your profile
            </Link>
          </div>
        </section>
      )}

      <form action="/auth/signout" method="post" className="mt-8 text-center">
        <button
          type="submit"
          className="rounded-full border border-black/[.12] px-6 py-3 text-sm font-medium transition-colors hover:bg-black/[.04] dark:border-white/[.18] dark:hover:bg-white/[.06]"
        >
          Sign out
        </button>
      </form>
    </main>
  );
}

// Small presentational helper for one label/value line in the profile list.
function Row({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex justify-between gap-4 py-3 text-sm">
      <dt className="text-gray-500 dark:text-gray-400">{label}</dt>
      <dd className="text-right font-medium">{value ?? "—"}</dd>
    </div>
  );
}
