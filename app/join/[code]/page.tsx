import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buttonClasses } from "@/components/ui/button";
import { Wordmark } from "@/components/nav/app-shell";
import SignInButton from "../../sign-in-button";
import { isUuid, normalizeJoinCode } from "@/lib/cohorts";
import { ensureLearner } from "@/lib/account-setup";
import { getMyCohort } from "@/lib/peer-cohort";
import { JoinIntent } from "../join-intent";
import { JoinCohortButton } from "../join-cohort-button";

export const metadata = { title: "Join — IK Peer Mocks" };

export default async function JoinPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ by?: string }>;
}) {
  const { code: rawCode } = await params;
  const { by: rawBy } = await searchParams;
  const code = normalizeJoinCode(rawCode);
  const by = isUuid(rawBy) ? rawBy : null;

  // The cohort behind this code (name + whether the link is on). Read with the
  // service-role client because the visitor may be signed out.
  const cohort = code
    ? ((await createAdminClient().from("peer_cohort").select("id, name, link_active").eq("join_code", code).maybeSingle())
        .data as { id: string; name: string; link_active: boolean } | null)
    : null;
  const active = cohort?.link_active === true;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let body: React.ReactNode;
  if (!cohort || !active || !code) {
    body = (
      <>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
          This join link isn&apos;t active
        </h1>
        <p className="mt-2 text-sm text-muted">
          Ask whoever shared it for a new one. You can still sign in and use IK Peer Mocks without a cohort.
        </p>
        {user ? (
          <Link href="/home" className={`${buttonClasses("primary", "lg")} mt-6 w-full`}>
            Go to your home
          </Link>
        ) : (
          <SignInButton />
        )}
      </>
    );
  } else if (!user) {
    body = (
      <>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">You&apos;re invited</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-foreground">Join {cohort.name}</h1>
        <p className="mt-2 text-sm text-muted">
          Practise 90-minute mock interviews with your cohort and other IK learners. Sign in to join.
        </p>
        <JoinIntent code={code} by={by} />
        <SignInButton />
      </>
    );
  } else {
    const setup = await ensureLearner(supabase);
    const mine = setup.ok ? await getMyCohort(supabase) : null;
    const current = mine?.cohort ?? null;
    const mode = current?.id === cohort.id ? "already" : current ? "move" : "join";
    body = (
      <>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">You&apos;re invited</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-foreground">Join {cohort.name}</h1>
        <p className="mt-2 text-sm text-muted">
          Your cohort shows up first in suggestions and on Browse, and you can invite classmates.
        </p>
        <JoinCohortButton code={code} by={by} mode={mode} cohortName={cohort.name} currentName={current?.name ?? null} />
      </>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 inline-block rounded-md bg-sidebar px-4 py-2.5">
          <Wordmark />
        </div>
        {body}
      </div>
    </main>
  );
}
