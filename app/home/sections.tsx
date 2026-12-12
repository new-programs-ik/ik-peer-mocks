import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { HeroBlock, heroLinkClass } from "@/components/ui/hero";
import { Countdown } from "@/components/ui/countdown";
import { CountUp } from "@/components/ui/count-up";
import { Stat, StatText } from "@/components/ui/stat";
import { WeekStrip } from "@/components/ui/week-strip";
import { DateBlock } from "@/components/ui/date-block";
import { formatRange } from "../request/availability";
import type { HomeData, NextAction, UpcomingSession } from "@/lib/home-data";
import { HelpLink } from "@/components/ui/help-link";

// Home sections, kept separate from the page so each state can be reviewed on
// its own. Order on the page: hero → needs you → quick actions → training →
// also coming up.

/* ------------------------------------------------------------ Consent ---- */

export function ConsentBar() {
  return (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-md border border-border border-l-4 border-l-primary bg-surface px-5 py-4">
      <div>
        <p className="font-semibold text-foreground">Choose how you&apos;d like to take part</p>
        <p className="mt-0.5 text-sm text-muted">A one-time choice before you book or accept mocks.</p>
      </div>
      <Link href="/consent" className={buttonClasses("primary", "sm")}>
        Review and choose
      </Link>
    </div>
  );
}

/* --------------------------------------------------------------- Heroes ---- */

export function NextMockHero({ s, tz, serverNow }: { s: UpcomingSession; tz: string; serverNow: number }) {
  return (
    <HeroBlock
      eyebrow="Next mock"
      title={s.topic ?? "Mock interview"}
      sub={
        <>
          with <span className="font-semibold text-on-hero">{s.other_name ?? "your partner"}</span> ·{" "}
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
              Open mock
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

function HeroNumber({ n, label }: { n: number; label: string }) {
  return (
    <div className="leading-none">
      <CountUp value={n} className="num block text-4xl font-semibold sm:text-6xl" />
      <div className="mt-2 text-sm font-medium text-hero-muted">{label}</div>
    </div>
  );
}

// No mock booked: the top thing to do. "find_partner" (nothing pending) is the
// "line up your next mock" hero, carrying both main actions itself.
export function ActionHero({ action, openRequests }: { action: NextAction; openRequests: number }) {
  if (action.kind === "invitation") {
    return (
      <HeroBlock
        eyebrow="Waiting for you"
        title={action.count === 1 ? action.label : `${action.count} people want to practice with you`}
        sub="Pick a time to book your next mock."
        actions={
          <Link href="/mocks?tab=invitations" className={buttonClasses("inverse", "md")}>
            Review invitations
          </Link>
        }
        aside={<HeroNumber n={action.count} label={action.count === 1 ? "invitation" : "invitations"} />}
      />
    );
  }
  if (action.kind === "reconfirm") {
    return (
      <HeroBlock
        eyebrow="Action needed"
        title="A time changed. Reconfirm to keep your mock."
        sub="Pick a new time from the updated free times."
        actions={
          <Link href="/mocks?tab=upcoming" className={buttonClasses("inverse", "md")}>
            Reconfirm now
          </Link>
        }
        aside={<HeroNumber n={action.count} label="to reconfirm" />}
      />
    );
  }
  if (action.kind === "feedback") {
    return (
      <HeroBlock
        eyebrow="Close out the rep"
        title="Leave a scorecard for your partner"
        sub="A few specific notes make the next mock better for both of you."
        actions={
          <Link href={`/sessions/${action.sessionId}`} className={buttonClasses("inverse", "md")}>
            Leave scorecard
          </Link>
        }
        aside={<HeroNumber n={action.count} label={action.count === 1 ? "scorecard owed" : "scorecards owed"} />}
      />
    );
  }
  return (
    <HeroBlock
      eyebrow="Ready for the next rep"
      title="Line up your next mock"
      sub="Post a request with your free times, or join a peer who's already looking."
      actions={
        <>
          <Link href="/request/new" className={buttonClasses("inverse", "md")}>
            Post a request
          </Link>
          <Link href="/browse" className={buttonClasses("inverseOutline", "md")}>
            Browse {openRequests > 0 ? `${openRequests} open request${openRequests === 1 ? "" : "s"}` : "open requests"}
          </Link>
        </>
      }
      aside={openRequests > 0 ? <HeroNumber n={openRequests} label={openRequests === 1 ? "open request" : "open requests"} /> : undefined}
    />
  );
}

/* ------------------------------------------------------- Quick actions ---- */

// The two main ways to get a mock, as big tappable tiles. Shown whenever the
// hero is about something else (a booked mock, an invite, a scorecard…).
export function QuickActions({ openRequests }: { openRequests: number }) {
  return (
    <section aria-label="Get another mock" className="grid gap-4 sm:grid-cols-2">
      <Link
        href="/request/new"
        className="group flex flex-col rounded-md border border-border bg-surface p-5 transition-colors hover:border-primary"
      >
        <span className="text-xs font-semibold uppercase tracking-wide text-subtle">Need a mock?</span>
        <span className="mt-1 font-display text-xl font-semibold text-foreground">Post a request</span>
        <span className="mt-1 flex-1 text-sm text-muted">
          Pick a topic and your free times. Peers matched to your role can book you.
        </span>
        <span className={`${buttonClasses("primary", "md")} mt-4 self-start`}>Post a request</span>
      </Link>
      <Link
        href="/browse"
        className="group flex flex-col rounded-md border border-border bg-surface p-5 transition-colors hover:border-primary"
      >
        <span className="text-xs font-semibold uppercase tracking-wide text-subtle">Help a peer</span>
        {openRequests > 0 ? (
          <span className="mt-1 flex items-baseline gap-2 font-display text-xl font-semibold text-foreground">
            <span className="num text-3xl text-primary">{openRequests}</span>
            {openRequests === 1 ? "open request" : "open requests"}
          </span>
        ) : (
          <span className="mt-1 font-display text-xl font-semibold text-foreground">No open requests right now</span>
        )}
        <span className="mt-1 flex-1 text-sm text-muted">
          {openRequests > 0
            ? "Raise a hand on a peer's request and propose one of their times."
            : "New ones appear here as peers post them — or post your own."}
        </span>
        <span className={`${buttonClasses("secondary", "md")} mt-4 self-start`}>Browse open requests</span>
      </Link>
    </section>
  );
}

/* ----------------------------------------------------------- Scoreboard ---- */

const RELIABILITY_CAPTION: Record<string, string> = {
  Excellent: "Shows up and rarely cancels late",
  Good: "Mostly on time, a few late changes",
  Mixed: "Some late cancels or no-shows",
  Low: "Frequent late cancels or no-shows",
  New: "Builds up after your first mocks",
};

export function Scoreboard({ progress: p }: { progress: HomeData["progress"] }) {
  // Real numbers only: the scoreboard appears once there's a first signal.
  if (p.completedTotal === 0 && p.ratingCount === 0) return null;
  const tier = p.reliabilityTier ?? "New";
  return (
    <section aria-labelledby="scoreboard-h">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <SectionTitle id="scoreboard-h">Your training</SectionTitle>
        <HelpLink to="numbers">What these numbers mean</HelpLink>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
        <Stat value={p.completedTotal} pad={2} label={p.completedTotal === 1 ? "mock done" : "mocks done"} />
        <Stat value={p.avgRating} decimals={1} label={p.ratingCount > 0 ? "average rating" : "no ratings yet"} />
        <Stat value={p.weekStreak} pad={2} label={p.weekStreak === 1 ? "week in a row" : "weeks in a row"} />
        <StatText value={tier} label="reliability" caption={RELIABILITY_CAPTION[tier]} />
      </div>
      <div className="mt-8">
        <p className="text-sm font-semibold text-foreground">Last 7 weeks</p>
        <WeekStrip counts={p.weeklyCounts} labels={p.weekLabels} className="mt-3" />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------ Needs you ---- */

export function NeedsYou({ attention: a }: { attention: HomeData["attention"] }) {
  const items: { label: string; href: string; n: number }[] = [
    { label: "Invitations to respond to", href: "/mocks?tab=invitations", n: a.invitations },
    { label: "Hands raised on your requests", href: "/mocks?tab=invitations", n: a.handraises },
    { label: "Mocks to reconfirm", href: "/mocks?tab=upcoming", n: a.reconfirms },
    { label: "New times to answer", href: "/mocks?tab=upcoming", n: a.newTimes },
    { label: "Scorecards to write", href: "/mocks?tab=past", n: a.feedbackOwed.length },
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

export function Upcoming({ sessions, tz }: { sessions: UpcomingSession[]; tz: string }) {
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
                <span className="block truncate font-semibold text-foreground">{s.topic ?? "Mock interview"}</span>
                <span className="block truncate text-sm text-muted">
                  with {s.other_name ?? "your partner"} · {formatRange(s.start_time, s.end_time, tz)}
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

/* ------------------------------------------------------------ First run ---- */

export function FirstRun({ openRequests }: { openRequests: number }) {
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
        sub="Peers matched to your role and level. 90-minute mocks. A scorecard after every one."
        actions={
          <>
            <Link href="/request/new" className={buttonClasses("inverse", "md")}>
              Post your first request
            </Link>
            <Link href="/browse" className={buttonClasses("inverseOutline", "md")}>
              Browse {openRequests > 0 ? `${openRequests} open requests` : "open requests"}
            </Link>
          </>
        }
        aside={
          <div className="leading-none">
            <span className="num block text-4xl font-semibold sm:text-6xl">90</span>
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
