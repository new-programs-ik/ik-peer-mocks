import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { PrivacyControls } from "./privacy-controls";
import { DangerZone } from "./danger-zone";

export const metadata = { title: "Settings — IK Peer Mocks" };

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: learners } = await supabase
    .from("learner")
    .select("id, participation_mode, consent_status");
  const me = learners?.[0] as
    | { participation_mode: string | null; consent_status: string | null }
    | undefined;
  if (!me) redirect("/onboarding");

  return (
    <PageContainer>
      <PageHeader title="Settings" />

      <section className="mt-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-subtle">Profile</h2>
        <Card className="mt-3">
          <h3 className="text-base font-semibold text-foreground">Your profile</h3>
          <p className="mt-1 text-sm text-muted">
            Update your role, skills, experience, and availability details.
          </p>
          <Link href="/onboarding" className={`${buttonClasses("secondary", "sm")} mt-4`}>
            Edit profile
          </Link>
        </Card>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-subtle">
          Privacy &amp; participation
        </h2>
        <div className="mt-3">
          <PrivacyControls currentMode={(me.participation_mode as string) || "named"} />
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-subtle">Manage account</h2>
        <div className="mt-3">
          <DangerZone />
        </div>
      </section>
    </PageContainer>
  );
}
