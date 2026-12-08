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

const OPEN_CAP = 3;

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

  // Cheap count for the create cap (own-row RLS scopes this to the caller).
  const { count } = await supabase
    .from("request")
    .select("id", { count: "exact", head: true })
    .eq("status", "open");
  const openCount = count ?? 0;
  const atCap = openCount >= OPEN_CAP;

  return (
    <PageContainer>
      <PageHeader
        title="My Requests"
        description={`Your practice requests · times shown in ${friendlyTz(tz)}.`}
        action={
          atCap ? (
            <span
              className={`${buttonClasses("primary", "sm")} cursor-not-allowed opacity-50`}
              aria-disabled="true"
            >
              Post a request
            </span>
          ) : (
            <Link href="/request/new" className={buttonClasses("primary", "sm")}>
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
            You have {OPEN_CAP} open requests — the maximum. Close, delete, or fill one (or let it
            expire) before posting another.
          </p>
        </Card>
      )}

      <Suspense fallback={<RequestsSkeleton />}>
        <RequestsList learnerId={me.id} tz={tz} />
      </Suspense>
    </PageContainer>
  );
}
