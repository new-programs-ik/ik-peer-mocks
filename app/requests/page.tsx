import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { PageContainer, PageHeader } from "@/components/ui/page";
import { friendlyTz } from "../request/timezone";
import { RequestsList } from "./requests-list";
import { RequestsSkeleton } from "./requests-skeleton";
import { OPEN_REQUEST_CAP as OPEN_CAP, placesUsed } from "@/lib/request-life";
import { serverClock } from "@/lib/training-stats";
import { HelpLink } from "@/components/ui/help-link";

export default async function RequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ created?: string; updated?: string }>;
}) {
  const { created, updated } = await searchParams;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  const { data: learners } = await supabase.from("learner").select("id, timezone");
  const me = learners?.[0] as { id: string; timezone: string | null } | undefined;
  if (!me) redirect("/onboarding");
  const tz = (me.timezone as string | null) || "UTC";

  // How many of the three places are in use. Own requests only, by name: while
  // someone is invited to a request, the database also lets them read that one.
  // A request holds a place while it is open and has not expired; the database
  // counts the same way before it accepts a new request.
  const { data: openRows } = await supabase
    .from("request")
    .select("status, expires_at")
    .eq("requester_id", me.id)
    .eq("status", "open");
  const openCount = placesUsed(
    (openRows as { status: string | null; expires_at: string | null }[] | null) ?? [],
    serverClock(),
  );
  const atCap = openCount >= OPEN_CAP;

  return (
    <PageContainer>
      <PageHeader
        title="My Requests"
        description={`Your practice requests · times shown in ${friendlyTz(tz)}.`}
        action={
          atCap ? (
            <span
              data-tour="req-post"
              className={`${buttonClasses("primary", "sm")} cursor-not-allowed opacity-50`}
              aria-disabled="true"
            >
              Post a request
            </span>
          ) : (
            <Link href="/request/new" data-tour="req-post" className={buttonClasses("primary", "sm")}>
              Post a request
            </Link>
          )
        }
      />

      {(created === "1" || updated === "1") && (
        <p className="mt-4 rounded-md border border-conf-high-soft bg-conf-high-soft px-4 py-3 text-sm text-conf-high">
          {created === "1" ? "Your request has been posted." : "Your changes have been saved."}
        </p>
      )}

      {atCap && (
        <Card className="mt-4 border-warning/30 bg-conf-fair-soft">
          <p className="text-sm text-conf-fair">
            You have {OPEN_CAP} open requests, the maximum. Close or delete one, or wait for one to
            be booked or to expire, before posting another.{" "}
            <HelpLink to="faq-requests">How requests work</HelpLink>
          </p>
        </Card>
      )}

      <Suspense fallback={<RequestsSkeleton />}>
        <RequestsList learnerId={me.id} tz={tz} />
      </Suspense>
    </PageContainer>
  );
}
