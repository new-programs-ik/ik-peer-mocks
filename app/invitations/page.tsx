import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { InvitationsList } from "./invitations-list";
import type { PendingInvitation } from "./types";

export default async function InvitationsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: learners } = await supabase.from("learner").select("id, timezone");
  if (!learners || learners.length === 0) redirect("/onboarding");
  const tz = ((learners[0].timezone as string | null) || "UTC") as string;

  // SECURITY DEFINER read: the caller's pending invitations (inviter name +
  // request details + open slots), scoped to the caller as invitee.
  const { data } = await supabase.rpc("get_my_pending_invitations");
  const invitations = (data as PendingInvitation[] | null) ?? [];

  return (
    <main className="mx-auto w-full max-w-2xl px-5 py-10 sm:py-14">
      <Link
        href="/dashboard"
        className="inline-flex items-center gap-1.5 text-sm text-subtle transition-colors hover:text-foreground"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
          <path
            fillRule="evenodd"
            d="M12.79 5.23a.75.75 0 0 1 0 1.06L9.06 10l3.73 3.71a.75.75 0 1 1-1.06 1.06l-4.25-4.24a.75.75 0 0 1 0-1.06l4.25-4.24a.75.75 0 0 1 1.06 0Z"
            clipRule="evenodd"
          />
        </svg>
        Back to dashboard
      </Link>

      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
        Your invitations
      </h1>
      <p className="mt-1 text-sm text-muted">Peers who invited you to practice with them.</p>

      {invitations.length === 0 ? (
        <Card className="mt-6 text-center">
          <h2 className="text-base font-semibold text-foreground">No pending invitations</h2>
          <p className="mt-2 text-sm text-muted">
            When a peer invites you to a mock interview, it&apos;ll show up here.
          </p>
          <div className="mt-6 flex justify-center">
            <Link href="/dashboard" className={buttonClasses("secondary", "sm")}>
              Back to dashboard
            </Link>
          </div>
        </Card>
      ) : (
        <InvitationsList invitations={invitations} tz={tz} />
      )}
    </main>
  );
}
