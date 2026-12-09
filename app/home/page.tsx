import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { refreshProfileSummary, summaryNeedsRefresh } from "@/lib/profile-summary";
import { buttonClasses } from "@/components/ui/button";
import { PageContainer } from "@/components/ui/page";
import { HeroBlock, heroLinkClass } from "@/components/ui/hero";
import { Countdown } from "@/components/ui/countdown";
import { CountUp } from "@/components/ui/count-up";
import { Stat } from "@/components/ui/stat";
import { WeekBars } from "@/components/ui/week-bars";
import { DateBlock } from "@/components/ui/date-block";
import { formatRange } from "../request/availability";
import { getHomeData, type HomeData, type NextAction, type UpcomingSession } from "@/lib/home-data";
import { ensureLearner, needsOnboarding } from "@/lib/account-setup";
import { SetupPending } from "./setup-pending";

export default async function HomePage() {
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

  return (
    <PageContainer>
      <p className="text-sm font-medium text-subtle">{today}</p>
      <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
        {greeting}
      </h1>

      {data.consentNeeded && <ConsentBar />}

      {data.isFirstRun ? (
        <FirstRun />
      ) : (
        <div className="mt-8 space-y-12">
          {data.nextSession ? (
            <NextMockHero s={data.nextSession} tz={data.tz} serverNow={data.serverNow} />
          ) : (
            <ActionHero action={data.nextAction} openRequests={data.discovery.openRequests} />
          )}
          <Scoreboard data={data} />
          <NeedsYou data={data} />
          <Upcoming
            sessions={data.nextSession ? data.upcoming.slice(1) : data.upcoming}
            tz={data.tz}
          />
          <Discovery openRequests={data.discovery.openRequests} />
        </div>
      )}
    </PageContainer>
  );
}

/* ------------------------------------------------------------ Consent ---- */

function ConsentBar() {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-md border border-border border-l-4 border-l-primary bg-surface px-5 py-4">
      <div>
        <p className="font-semibold text-foreground">Choose how you&apos;d like to take part</p>
        <p className="mt-0.5 text-sm text-muted">A one-time choice before you book or accept sessions.</p>
      </div>
      <Link href="/consent" className={buttonClasses("primary", "sm")}>
        Review and choose
      </Link>
    </div>
  );
}

/* --------------------------------------------------------------- Heroes ---- */

function NextMockHero({ s, tz, serverNow }: { s: UpcomingSession; tz: string; serverNow: number }) {
  return (
    <HeroBlock
      eyebrow="Next mock"
      title={s.topic ?? "Mock interview"}
      sub={
        <>
          with <span className="font-semibold text-on-hero">{s.other_name ?? "your peer"}</span> ·{" "}
          {formatRange(s.start_time, s.end_time, tz)}
        </>
      }
      actions={
        <>
          {s.meet_link ? (
            <a href={s.meet_link} target="_blank" rel="noopener noreferrer" className={buttonClasses("inverse", "md")}>
              Join Google Meet
            </a>
          ) : (
            <Link href={`/sessions/${s.session_id}`} className={buttonClasses("inverse", "md")}>
              Open session
            </Link>
          )}
          <Link href={`/sessions/${s.session_id}`} className={heroLinkClass}>
            Details
          </Link>
        </>
      }
      aside={<Countdown startIso={s.start_time} endIso={s.end_time} serverNow={serverNow} />}
    />
  );
}

function ActionHero({ action, openRequests }: { action: NextAction; openRequests: number }) {
  const big = (n: number, label: string) => (
    <div className="leading-none">
      <CountUp value={n} className="num block text-6xl font-semibold sm:text-7xl" />
      <div className="mt-2 text-sm font-medium text-hero-muted">{label}</div>
    </div>
  );

  if (action.kind === "invitation") {
    return (
      <HeroBlock
        eyebrow="Waiting for you"
        title={action.count === 1 ? action.label : `${action.count} people want to practice with you`}
        sub="Pick a time to lock in your next rep."
        actions={
          <Link href="/mocks?tab=invitations" className={buttonClasses("inverse", "md")}>
            Review invitations
          </Link>
        }
        aside={big(action.count, action.count === 1 ? "invitation" : "invitations")}
      />
    );
  }
  if (action.kind === "reconfirm") {
    return (
      <HeroBlock
        eyebrow="Action needed"
        title="A time changed. Reconfirm to keep your mock."
        sub="Pick a new slot from the updated times."
        actions={
          <Link href="/mocks?tab=upcoming" className={buttonClasses("inverse", "md")}>
            Reconfirm now
          </Link>
        }
        aside={big(action.count, "to reconfirm")}
      />
    );
  }
  if (action.kind === "feedback") {
    return (
      <HeroBlock
        eyebrow="Close out the rep"
        title="Leave feedback for your partner"
        sub="A few specific notes make the next mock better for both of you."
        actions={
          <Link href={`/sessions/${action.sessionId}`} className={buttonClasses("inverse", "md")}>
            Leave feedback
          </Link>
        }
        aside={big(action.count, action.count === 1 ? "feedback owed" : "feedbacks owed")}
      />
    );
  }
  return (
    <HeroBlock
      eyebrow="Ready for the next rep"
      title="Line up your next mock"
      sub="Post a request with your times, or join someone who's already looking."
      actions={
        <>
          <Link href="/request/new" className={buttonClasses("inverse", "md")}>
            Post a request
          </Link>
          <Link href="/browse" className={heroLinkClass}>
            Browse open requests
          </Link>
        </>
      }
      aside={openRequests > 0 ? big(openRequests, openRequests === 1 ? "open request" : "open requests") : undefined}
    />
  );
}

/* ----------------------------------------------------------- Scoreboard ---- */

function Scoreboard({ data }: { data: HomeData }) {
  const p = data.progress;
  // Real numbers only: the scoreboard appears once there's a first signal.
  if (p.completedTotal === 0 && p.ratingCount === 0) return null;
  return (
    <section aria-labelledby="scoreboard-h">
      <SectionTitle id="scoreboard-h">Your training</SectionTitle>
      <div className="mt-4 grid grid-cols-3 gap-4 sm:gap-8">
        <Stat value={p.completedTotal} pad={2} label={p.completedTotal === 1 ? "mock done" : "mocks done"} />
        <Stat value={p.avgRating} decimals={1} label={p.ratingCount > 0 ? "avg rating" : "no ratings yet"} />
        <Stat value={p.weekStreak} pad={2} label={p.weekStreak === 1 ? "week in a row" : "weeks in a row"} />
      </div>
      <div className="mt-8 grid gap-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <WeekBars counts={p.weeklyCounts} />
        {p.reliabilityTier && p.reliabilityTier !== "New" && (
          <p className="text-sm text-muted sm:text-right">
            Reliability <span className="ml-1 font-semibold text-foreground">{p.reliabilityTier}</span>
          </p>
        )}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ Needs you ---- */

function NeedsYou({ data }: { data: HomeData }) {
  const a = data.attention;
  const items: { label: string; href: string; n: number }[] = [
    { label: "Invitations to respond to", href: "/mocks?tab=invitations", n: a.invitations },
    { label: "Hands raised on your requests", href: "/mocks?tab=invitations", n: a.handraises },
    { label: "Sessions to reconfirm", href: "/mocks?tab=upcoming", n: a.reconfirms },
    { label: "Feedback to write", href: "/mocks?tab=past", n: a.feedbackOwed.length },
  ].filter((i) => i.n > 0);

  if (items.length === 0) return null;

  return (
    <section aria-labelledby="needs-h">
      <SectionTitle id="needs-h">Needs you</SectionTitle>
      <ul className="stagger mt-3 divide-y divide-border border-y border-border">
        {items.map((i, idx) => (
          <li key={i.label} style={{ "--i": idx } as React.CSSProperties}>
            <Link
              href={i.href}
              className="group flex items-center gap-5 px-1 py-4 transition-colors hover:bg-surface-muted"
            >
              <span className="num w-10 text-3xl font-semibold text-primary">{i.n}</span>
              <span className="flex-1 font-medium text-foreground">{i.label}</span>
              <span className="text-subtle transition-transform group-hover:translate-x-1" aria-hidden="true">
                →
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------- Upcoming ---- */

function Upcoming({ sessions, tz }: { sessions: UpcomingSession[]; tz: string }) {
  if (sessions.length === 0) return null;
  const shown = sessions.slice(0, 4);
  return (
    <section aria-labelledby="upcoming-h">
      <div className="flex items-end justify-between">
        <SectionTitle id="upcoming-h">Also coming up</SectionTitle>
        {sessions.length > shown.length && (
          <Link href="/mocks?tab=upcoming" className="text-sm font-semibold text-primary hover:underline">
            View all
          </Link>
        )}
      </div>
      <ul className="stagger mt-3 divide-y divide-border border-y border-border">
        {shown.map((s, idx) => (
          <li key={s.session_id} style={{ "--i": idx } as React.CSSProperties}>
            <Link
              href={`/sessions/${s.session_id}`}
              className="group flex items-center gap-5 px-1 py-4 transition-colors hover:bg-surface-muted"
            >
              <DateBlock iso={s.start_time} tz={tz} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-foreground">
                  {s.topic ?? "Mock interview"}
                </span>
                <span className="block truncate text-sm text-muted">
                  with {s.other_name ?? "your peer"} · {formatRange(s.start_time, s.end_time, tz)}
                </span>
              </span>
              <span className="text-subtle transition-transform group-hover:translate-x-1" aria-hidden="true">
                →
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------ Discovery ---- */

function Discovery({ openRequests }: { openRequests: number }) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-4 border-t-2 border-foreground pt-5">
      <div>
        <p className="font-display text-xl font-semibold text-foreground">
          {openRequests > 0 ? (
            <>
              <span className="num text-primary">{openRequests}</span> open request
              {openRequests === 1 ? "" : "s"} you could join
            </>
          ) : (
            "Find a practice partner"
          )}
        </p>
        <p className="mt-1 text-sm text-muted">Helping a peer practice is the fastest way to a mock of your own.</p>
      </div>
      <Link href="/browse" className={buttonClasses("secondary", "md")}>
        Browse open requests
      </Link>
    </section>
  );
}

/* ------------------------------------------------------------ First run ---- */

function FirstRun() {
  const steps = [
    { n: "01", title: "Check your profile", body: "Your role, level and skills decide who you're matched with.", href: "/onboarding", cta: "Review profile" },
    { n: "02", title: "Post a request", body: "Say what you want to practice and when you're free.", href: "/request/new", cta: "Post a request" },
    { n: "03", title: "Or join someone", body: "Raise a hand on a peer's open request and propose a time.", href: "/browse", cta: "Browse requests" },
  ];
  return (
    <div className="mt-8 space-y-12">
      <HeroBlock
        eyebrow="Rep one"
        title="Your first mock is one request away"
        sub="Peers matched to your role and level. 90-minute sessions. Real feedback after every rep."
        actions={
          <>
            <Link href="/request/new" className={buttonClasses("inverse", "md")}>
              Post your first request
            </Link>
            <Link href="/browse" className={heroLinkClass}>
              Browse open requests
            </Link>
          </>
        }
        aside={
          <div className="leading-none">
            <span className="num block text-6xl font-semibold sm:text-7xl">90</span>
            <span className="mt-2 block text-sm font-medium text-hero-muted">minutes per mock</span>
          </div>
        }
      />
      <ol className="stagger grid gap-8 sm:grid-cols-3">
        {steps.map((s, idx) => (
          <li key={s.n} style={{ "--i": idx } as React.CSSProperties} className="border-t-2 border-foreground pt-3">
            <span className="num block text-4xl font-semibold text-primary">{s.n}</span>
            <h3 className="mt-3 font-display text-lg font-semibold text-foreground">{s.title}</h3>
            <p className="mt-1 text-sm text-muted">{s.body}</p>
            <Link href={s.href} className="mt-3 inline-block text-sm font-semibold text-primary hover:underline">
              {s.cta} →
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* --------------------------------------------------------------- Shared ---- */

function SectionTitle({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="font-display text-xl font-semibold tracking-tight text-foreground">
      {children}
    </h2>
  );
}
