import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { JOIN_INTENT_COOKIE, appUrl, buildJoinUrl } from "@/lib/cohorts";
import { getMyCohort } from "@/lib/peer-cohort";
import { InviteClassmates } from "../join/invite-classmates";
import { after } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { refreshProfileSummary, summaryNeedsRefresh } from "@/lib/profile-summary";
import { PageContainer } from "@/components/ui/page";
import { getHomeData } from "@/lib/home-data";
import { ensureLearner, needsOnboarding } from "@/lib/account-setup";
import { LIST_OFF_COOKIE, firstMock } from "@/lib/first-mock";
import { formatRange } from "../request/availability";
import { FirstMockList } from "./first-mock-list";
import { SetupPending } from "./setup-pending";
import {
  ActionHero,
  ConsentBar,
  FirstRunHero,
  NeedsYou,
  NextMockHero,
  QuickActions,
  Scoreboard,
  Upcoming,
} from "./sections";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ joined?: string; updated?: string }>;
}) {
  const { joined, updated } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/");

  // Sign-in bootstrap: resolve-or-create the learner row and AWAIT it before
  // routing. On a genuine failure show a brief "setting up…" state (which
  // self-retries), never the error screen.
  const setup = await ensureLearner(supabase);
  if (!setup.ok) return <SetupPending />;

  // A cohort join link was opened before signing in: finish joining first.
  const jar = await cookies();
  if (jar.get(JOIN_INTENT_COOKIE)) redirect("/join/complete");

  // Profile not yet confirmed -> send them to onboarding (the row now exists, so
  // onboarding renders the form directly — no flash, no manual refresh).
  if (needsOnboarding(setup.status)) redirect("/onboarding");

  // Catch-up for members whose AI profile summary is missing, came from the
  // import, or was a stand-in from an AI outage: rewrite it in the background
  // from their saved profile (the page doesn't wait for it).
  if (summaryNeedsRefresh(setup.summary)) {
    const learnerId = setup.learnerId;
    after(() => refreshProfileSummary(learnerId));
  }

  const data = await getHomeData(supabase);
  if (!data) return <SetupPending />;

  const mine = await getMyCohort(supabase);
  const myCohort = mine?.cohort ?? null;

  const today = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: data.tz,
  }).format(new Date(data.serverNow));
  const greeting = !data.firstName
    ? "Welcome to IK Peer Mocks"
    : data.isFirstRun
      ? `Welcome, ${data.firstName}`
      : `Good to see you, ${data.firstName}`;

  const openRequests = data.discovery.openRequests;
  // The "line up your next mock" hero already carries Post + Browse, so the
  // quick-action tiles only appear when the hero is about something else.
  const heroHasActions = !data.nextSession && data.nextAction.kind === "find_partner";

  // "Your first mock": shown until the first scorecard is written (then once
  // more, to say so), unless this person put it away on this device.
  const { attention: a, waiting: w, nextSession: next } = data;
  const owed = a.feedbackOwed[0] ?? null;
  const list = firstMock({
    agreed: !data.consentNeeded,
    openRequests: w.openRequests,
    staleRequests: w.staleRequests,
    staleRequestId: w.staleRequestId,
    invitesSent: w.invitesSent,
    handsRaised: w.handsRaised,
    invitedBy: w.invitedBy,
    handsFrom: w.handsFrom,
    toReconfirm: a.reconfirms,
    next: next && { id: next.session_id, who: next.other_name, when: formatRange(next.start_time, next.end_time, data.tz) },
    owed: owed && { id: owed.session_id, who: owed.other_name },
    finished: data.scorecardsWritten,
  });
  const listOn = data.scorecardsWritten <= 1 && jar.get(LIST_OFF_COOKIE)?.value !== data.who;
  const guiding = listOn && !list.finished;
  // "Needs you" leaves out the one thing the list's next step already names, with
  // its button. Everything else that is waiting stays in it.
  const covered = guiding ? list.covers : null;
  const needsYou = {
    ...a,
    invitations: covered === "answers" ? 0 : a.invitations,
    handraises: covered === "answers" ? 0 : a.handraises,
    reconfirms: covered === "reconfirm" ? 0 : a.reconfirms,
    feedbackOwed: covered === "scorecard" && a.feedbackOwed.length === 1 ? [] : a.feedbackOwed,
  };

  return (
    <PageContainer>
      <p className="text-sm font-medium text-subtle">{today}</p>
      <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
        {greeting}
      </h1>

      {/* Arriving from the profile form: say that the save went through. */}
      {updated === "1" && (
        <p
          role="status"
          className="mt-4 rounded-md border border-conf-high-soft bg-conf-high-soft px-4 py-3 text-sm text-conf-high"
        >
          Your profile has been saved.
        </p>
      )}

      {myCohort && (
        <div className="mt-3">
          {joined === "1" && (
            <p className="mb-3 rounded-md border border-primary/30 bg-primary-soft px-4 py-3 text-sm text-foreground">
              Welcome to <strong>{myCohort.name}</strong>! Your cohort shows up first in suggestions and on Browse.
            </p>
          )}
          <InviteClassmates
            cohortName={myCohort.name}
            inviteUrl={myCohort.link_active && mine ? buildJoinUrl(appUrl(), myCohort.join_code, mine.learnerId) : null}
          />
        </div>
      )}

      {/* With the list on screen, choosing how to take part is its next step. */}
      {data.consentNeeded && !listOn && <ConsentBar />}

      <div className="mt-8 space-y-10">
        {data.nextSession ? (
          <NextMockHero s={data.nextSession} tz={data.tz} serverNow={data.serverNow} />
        ) : data.isFirstRun ? (
          <FirstRunHero openRequests={openRequests} />
        ) : (
          <ActionHero
            action={data.nextAction}
            openRequests={openRequests}
            mocksDone={data.progress.completedTotal}
          />
        )}
        {listOn && <FirstMockList list={list} who={data.who} />}
        <NeedsYou attention={needsYou} />
        {!heroHasActions && !guiding && <QuickActions openRequests={openRequests} />}
        <Scoreboard progress={data.progress} />
        <Upcoming sessions={data.nextSession ? data.upcoming.slice(1) : data.upcoming} tz={data.tz} />
      </div>
    </PageContainer>
  );
}
