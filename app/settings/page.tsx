import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { PrivacyControls } from "./privacy-controls";
import { DangerZone } from "./danger-zone";
import { getMyCohort } from "@/lib/peer-cohort";
import { appUrl, buildJoinUrl } from "@/lib/cohorts";
import { InviteClassmates } from "../join/invite-classmates";
import { SendFeedbackButton } from "@/components/feedback/send-feedback-button";

export const metadata = { title: "Settings — IK Peer Mocks" };

export default async function SettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: learners } = await supabase
    .from("learner")
    .select("id, participation_mode, consent_status, is_admin");
  const me = learners?.[0] as
    | { participation_mode: string | null; consent_status: string | null; is_admin: boolean | null }
    | undefined;
  if (!me) redirect("/onboarding");
  const mine = await getMyCohort(supabase);

  return (
    <PageContainer>
      <div className="flex items-center gap-2">
        <PageHeader title="Settings" />
        {me.is_admin === true && (
          <span className="mt-1 inline-flex items-center rounded-sm bg-foreground/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-foreground">
            Admin
          </span>
        )}
      </div>

      <p className="mt-1 text-sm text-subtle">{user.email}</p>

      <section className="mt-6">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-subtle">Profile</h2>
        <Card className="mt-3" data-tour="settings-profile">
          <h3 className="text-base font-semibold text-foreground">Your profile</h3>
          <p className="mt-1 text-sm text-muted">
            Update your name, role, skills, experience and time zone.
          </p>
          <Link href="/onboarding" className={`${buttonClasses("secondary", "sm")} mt-4`}>
            Edit profile
          </Link>
        </Card>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-subtle">Your cohort</h2>
        <Card className="mt-3">
          {mine?.cohort ? (
            <InviteClassmates
              cohortName={mine.cohort.name}
              inviteUrl={mine.cohort.link_active ? buildJoinUrl(appUrl(), mine.cohort.join_code, mine.learnerId) : null}
            />
          ) : (
            <p className="text-sm text-muted">You&apos;re not in a cohort. Ask IK or a classmate for a join link.</p>
          )}
        </Card>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-subtle">
          Privacy &amp; participation
        </h2>
        <div className="mt-3" data-tour="settings-privacy">
          <PrivacyControls currentMode={(me.participation_mode as string) || "named"} />
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-subtle">Feedback</h2>
        <Card className="mt-3">
          <h3 className="text-base font-semibold text-foreground">Help us improve IK Peer Mocks</h3>
          <p className="mt-1 text-sm text-muted">
            Send an idea, something that&apos;s wrong, or something you like. Only the IK team reads it.
          </p>
          <SendFeedbackButton variant="button" className="mt-4" />
        </Card>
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
