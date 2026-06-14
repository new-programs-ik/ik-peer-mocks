import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { PageContainer, PageHeader } from "@/components/ui/page";

// Home is a placeholder for now (Move 2 designs it). It still performs the
// first-load bootstrap: claim the learner's seeded row, send brand-new users to
// onboarding, and surface the consent prompt when needed.
export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  await supabase.rpc("claim_learner_row");

  const { data: learners } = await supabase
    .from("learner")
    .select("id, full_name, consent_status, participation_mode");
  const me = learners?.[0] ?? null;
  if (!me) redirect("/onboarding");

  const needsConsent = !(
    me.consent_status === "agreed" &&
    (me.participation_mode === "named" || me.participation_mode === "anonymous")
  );
  const firstName = (me.full_name as string | null)?.split(/\s+/)[0] ?? null;

  return (
    <PageContainer>
      <PageHeader
        title={firstName ? `Welcome back, ${firstName}` : "Welcome to IK Peer Mocks"}
        description="Practice interviews with your peers."
      />

      {needsConsent && (
        <Card className="mt-6 border-primary/30 bg-primary/5">
          <h2 className="text-base font-semibold text-foreground">
            Choose how you&apos;d like to take part
          </h2>
          <p className="mt-1 text-sm text-muted">
            You&apos;ll need to do this before booking or accepting sessions.
          </p>
          <Link href="/consent" className={`${buttonClasses("primary", "sm")} mt-4`}>
            Review &amp; choose
          </Link>
        </Card>
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Card>
          <h3 className="text-base font-semibold text-foreground">Need practice?</h3>
          <p className="mt-1 text-sm text-muted">
            Post a request with your availability and we&apos;ll suggest peers to invite.
          </p>
          <Link href="/request/new" className={`${buttonClasses("primary", "sm")} mt-4`}>
            Request a mock
          </Link>
        </Card>
        <Card>
          <h3 className="text-base font-semibold text-foreground">Want to help?</h3>
          <p className="mt-1 text-sm text-muted">
            Browse peers&apos; open requests and raise a hand to practice with them.
          </p>
          <Link href="/browse" className={`${buttonClasses("secondary", "sm")} mt-4`}>
            Browse open requests
          </Link>
        </Card>
      </div>
    </PageContainer>
  );
}
