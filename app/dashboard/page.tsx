import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

// Protected page. If there is no signed-in user, bounce to the landing page.
export default async function Dashboard() {
  // This is the USER SESSION client (publishable/anon key + the user's auth
  // cookies). It is NOT the service-role client — the web app never uses that.
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/");
  }

  // --- Claim-on-sign-in (runs here, where the session is fully established) ---
  // Call the SECURITY DEFINER function claim_learner_row(): it resolves the
  // caller's email from the JWT (top-level OR user_metadata) and links the
  // matching unclaimed learner row to this account. Returns the number of rows
  // claimed. Idempotent: 0 once already claimed.
  const claim = await supabase.rpc("claim_learner_row");
  const claimedCount = (claim.data as number | null) ?? 0;

  // --- TEMPORARY: ask the DB what it sees in this caller's token ---
  const ident = await supabase.rpc("claim_debug_identity");
  const id0 = (
    ident.data as
      | {
          jwt_top_level_email: string | null;
          jwt_user_metadata_email: string | null;
          jwt_uid: string | null;
        }[]
      | null
  )?.[0];

  // --- Read this account's learner row(s). The own-row SELECT policy returns
  //     only rows belonging to this account. ---
  const read = await supabase
    .from("learner")
    .select(
      "full_name, cohort, primary_domain, total_experience_years, timezone, status",
    );

  const learners = read.data;
  const visibleCount = learners?.length ?? 0;
  const profile = learners?.[0] ?? null;

  const debugLines = [
    "=== TEMPORARY DEBUG — remove before launch ===",
    "client: USER SESSION client (publishable/anon key + auth cookies) — NOT service-role",
    `getUser().id              : ${user.id}`,
    `getUser().email           : ${user.email ?? "(none)"}`,
    `claim_learner_row() rows  : ${claimedCount}`,
    `claim_learner_row() error : ${claim.error?.message ?? "none"}`,
    `follow-up SELECT rows     : ${visibleCount}`,
    `follow-up SELECT error    : ${read.error?.message ?? "none"}`,
    "--- token as seen by the database ---",
    `jwt_top_level_email       : ${id0?.jwt_top_level_email ?? "(null)"}`,
    `jwt_user_metadata_email   : ${id0?.jwt_user_metadata_email ?? "(null)"}`,
    `jwt_uid                   : ${id0?.jwt_uid ?? "(null)"}`,
    `claim_debug_identity error: ${ident.error?.message ?? "none"}`,
  ].join("\n");

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-6 py-16">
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
        </section>
      ) : (
        <section className="w-full max-w-md text-center">
          <h1 className="text-2xl font-semibold tracking-tight">
            Signed in as {user.email}
          </h1>
          <p className="mt-4 text-gray-600 dark:text-gray-300">
            We don&apos;t have an onboarding record for this email yet — please
            contact your program team.
          </p>
        </section>
      )}

      {/* TEMPORARY DIAGNOSTIC — remove before launch. Proves RLS isolation: a
          signed-in user can only ever see their own learner row, so N must be 1
          for a claimed account (0 if their email isn't in the onboarding data). */}
      <p className="mt-8 text-center text-xs text-gray-400">
        [diagnostic] Learner records visible to your account: {visibleCount}
      </p>

      {/* TEMPORARY DEBUG PANEL — remove before launch. */}
      <pre className="mt-6 w-full max-w-md overflow-x-auto rounded-md border border-black/[.12] bg-black/[.03] p-4 text-left text-xs leading-relaxed dark:border-white/[.18] dark:bg-white/[.04]">
        {debugLines}
      </pre>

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
