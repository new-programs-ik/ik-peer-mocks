import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { refreshProfileSummary, summaryNeedsRefresh } from "@/lib/profile-summary";
import { Card } from "@/components/ui/card";
import { buttonClasses } from "@/components/ui/button";
import { PageContainer, PageHeader } from "@/components/ui/page";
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

  // First visit: "Welcome, Name" (not "back"); the getting-started card below
  // then has its own non-greeting heading so the page doesn't say welcome twice.
  const greeting = !data.firstName
    ? "Welcome to IK Peer Mocks"
    : data.isFirstRun
      ? `Welcome, ${data.firstName}`
      : `Welcome back, ${data.firstName}`;

  return (
    <PageContainer>
      <PageHeader title={greeting} description="Your launchpad for peer mock interviews." />

      {data.consentNeeded && (
        <Card className="mt-6 border-primary/30 bg-primary-soft">
          <h2 className="text-base font-semibold text-foreground">
            Choose how you&apos;d like to take part
          </h2>
          <p className="mt-1 text-sm text-muted">
            A quick one-time choice before you book or accept sessions.
          </p>
          <Link href="/consent" className={`${buttonClasses("primary", "sm")} mt-4`}>
            Review &amp; choose
          </Link>
        </Card>
      )}

      {data.isFirstRun ? (
        <GettingStarted />
      ) : (
        <div className="mt-6 space-y-8">
          <Hero action={data.nextAction} tz={data.tz} />
          <Attention data={data} />
          <Upcoming sessions={data.upcoming} tz={data.tz} />
          <Progress data={data} />
          <Discovery openRequests={data.discovery.openRequests} />
        </div>
      )}
    </PageContainer>
  );
}

/* ---------------------------------------------------------------- Hero ---- */

function Hero({ action, tz }: { action: NextAction; tz: string }) {
  if (action.kind === "join") {
    const s = action.session;
    const when = action.minutesUntil <= 0 ? "in progress now" : `starts in ${action.minutesUntil} min`;
    return (
      <HeroShell tone="accent" eyebrow="Up next" title={`Your mock with ${s.other_name ?? "your peer"} ${when}`} sub={formatRange(s.start_time, s.end_time, tz)}>
        {s.meet_link ? (
          <a href={s.meet_link} target="_blank" rel="noopener noreferrer" className={buttonClasses("accent", "md")}>
            Join Google Meet
          </a>
        ) : (
          <Link href={`/sessions/${s.session_id}`} className={buttonClasses("accent", "md")}>
            Open session
          </Link>
        )}
        <Link href={`/sessions/${s.session_id}`} className={buttonClasses("subtle", "md")}>
          Details
        </Link>
      </HeroShell>
    );
  }
  if (action.kind === "invitation") {
    return (
      <HeroShell
        tone="primary"
        eyebrow="Waiting for you"
        title={action.count === 1 ? action.label : `You have ${action.count} invitations`}
        sub={action.count === 1 ? "Pick a time to lock it in." : "Review them and pick times that work."}
      >
        <Link href="/mocks?tab=invitations" className={buttonClasses("primary", "md")}>
          Review invitations
        </Link>
      </HeroShell>
    );
  }
  if (action.kind === "reconfirm") {
    return (
      <HeroShell
        tone="primary"
        eyebrow="Action needed"
        title={`${action.count} session${action.count === 1 ? "" : "s"} need reconfirming`}
        sub="A time changed — pick a new slot to keep your mock."
      >
        <Link href="/mocks?tab=upcoming" className={buttonClasses("primary", "md")}>
          Reconfirm now
        </Link>
      </HeroShell>
    );
  }
  if (action.kind === "feedback") {
    return (
      <HeroShell
        tone="primary"
        eyebrow="Help your peer grow"
        title={`Share feedback from ${action.count === 1 ? "your last mock" : `${action.count} mocks`}`}
        sub="A few honest notes make a big difference — and it only takes a minute."
      >
        <Link href={`/sessions/${action.sessionId}`} className={buttonClasses("primary", "md")}>
          Leave feedback
        </Link>
      </HeroShell>
    );
  }
  return (
    <HeroShell
      tone="primary"
      eyebrow="Ready when you are"
      title="Line up your next mock"
      sub="Post a request with your availability, or browse peers looking to practice."
    >
      <Link href="/request/new" className={buttonClasses("primary", "md")}>
        Request a mock
      </Link>
      <Link href="/browse" className={buttonClasses("secondary", "md")}>
        Browse partners
      </Link>
    </HeroShell>
  );
}

function HeroShell({
  tone,
  eyebrow,
  title,
  sub,
  children,
}: {
  tone: "primary" | "accent";
  eyebrow: string;
  title: string;
  sub: string;
  children: React.ReactNode;
}) {
  const ring = tone === "accent" ? "border-accent/30 bg-accent-soft" : "border-primary/30 bg-primary-soft";
  const eyebrowColor = tone === "accent" ? "text-accent-strong" : "text-primary";
  return (
    <Card className={`animate-rise ${ring}`}>
      <p className={`text-xs font-semibold uppercase tracking-wide ${eyebrowColor}`}>{eyebrow}</p>
      <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{title}</h2>
      <p className="mt-1.5 text-sm text-muted">{sub}</p>
      <div className="mt-5 flex flex-wrap items-center gap-3">{children}</div>
    </Card>
  );
}

/* ----------------------------------------------------------- Attention ---- */

function Attention({ data }: { data: HomeData }) {
  const a = data.attention;
  const items: { label: string; href: string; n: number }[] = [
    { label: "Invitations to respond to", href: "/mocks?tab=invitations", n: a.invitations },
    { label: "Hands raised on your requests", href: "/mocks?tab=invitations", n: a.handraises },
    { label: "Sessions to reconfirm", href: "/mocks?tab=upcoming", n: a.reconfirms },
    { label: "Feedback to share", href: "/mocks?tab=past", n: a.feedbackOwed.length },
  ].filter((i) => i.n > 0);

  if (items.length === 0) return null;

  return (
    <section>
      <h3 className="text-sm font-semibold text-foreground">Needs your attention</h3>
      <ul className="stagger mt-3 space-y-2">
        {items.map((i, idx) => (
          <li key={i.label} style={{ "--i": idx } as React.CSSProperties}>
            <Link
              href={i.href}
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-3 shadow-card transition-all hover:-translate-y-0.5 hover:shadow-card-hover"
            >
              <span className="flex items-center gap-3">
                <span className="inline-flex min-w-[24px] items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-on-primary">
                  {i.n}
                </span>
                <span className="text-sm font-medium text-foreground">{i.label}</span>
              </span>
              <span className="text-subtle" aria-hidden="true">→</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------ Upcoming ---- */

function Upcoming({ sessions, tz }: { sessions: UpcomingSession[]; tz: string }) {
  if (sessions.length === 0) return null;
  const shown = sessions.slice(0, 4);
  return (
    <section>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground">Your upcoming mocks</h3>
        {sessions.length > shown.length && (
          <Link href="/mocks?tab=upcoming" className="text-sm text-primary hover:underline">
            View all
          </Link>
        )}
      </div>
      <ul className="stagger mt-3 space-y-3">
        {shown.map((s, idx) => {
          const soon = (new Date(s.start_time).getTime() - Date.now()) / 60000 <= 30;
          return (
            <li key={s.session_id} style={{ "--i": idx } as React.CSSProperties}>
              <Card interactive className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    With {s.other_name ?? "your peer"}
                  </p>
                  <p className="mt-0.5 text-sm text-muted">{formatRange(s.start_time, s.end_time, tz)}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {soon && s.meet_link && (
                    <a
                      href={s.meet_link}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={buttonClasses("accent", "sm")}
                    >
                      Join
                    </a>
                  )}
                  <Link href={`/sessions/${s.session_id}`} className="text-sm text-primary hover:underline">
                    Details
                  </Link>
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ------------------------------------------------------------ Progress ---- */

function Progress({ data }: { data: HomeData }) {
  const p = data.progress;
  // Only show once there's a real signal (keeps it encouraging, not empty).
  if (p.completedTotal === 0 && p.completedThisMonth === 0 && p.recentRating === null) return null;
  const tiles: { label: string; value: string }[] = [
    { label: "Mocks completed", value: String(p.completedTotal) },
    { label: "This month", value: String(p.completedThisMonth) },
  ];
  if (p.recentRating !== null) {
    tiles.push({ label: "Recent rating", value: `${"★".repeat(p.recentRating)}${"☆".repeat(5 - p.recentRating)}` });
  }
  if (p.reliabilityTier && p.reliabilityTier !== "New") {
    tiles.push({ label: "Reliability", value: p.reliabilityTier });
  }
  return (
    <section>
      <h3 className="text-sm font-semibold text-foreground">Your progress</h3>
      <p className="mt-1 text-sm text-muted">Nice momentum — every mock builds your interview muscle.</p>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-xl border border-border bg-surface px-4 py-3 shadow-card">
            <p className="text-lg font-semibold text-foreground">{t.value}</p>
            <p className="mt-0.5 text-xs text-subtle">{t.label}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ----------------------------------------------------------- Discovery ---- */

function Discovery({ openRequests }: { openRequests: number }) {
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-sm font-semibold text-foreground">
          {openRequests > 0
            ? `${openRequests} open request${openRequests === 1 ? "" : "s"} you could practice with`
            : "Find a practice partner"}
        </h3>
        <p className="mt-0.5 text-sm text-muted">Helping a peer is the fastest way to a mock of your own.</p>
      </div>
      <Link href="/browse" className={buttonClasses("secondary", "sm")}>
        Browse open requests
      </Link>
    </Card>
  );
}

/* ------------------------------------------------------ Getting started ---- */

function GettingStarted() {
  const steps = [
    {
      n: 1,
      title: "Complete your profile",
      body: "Tell us your role, skills, and experience so we can match you well.",
      href: "/onboarding",
      cta: "Review profile",
      done: false,
    },
    {
      n: 2,
      title: "Post your first request",
      body: "Share what you want to practice and a few times that work for you.",
      href: "/request/new",
      cta: "Request a mock",
      done: false,
    },
    {
      n: 3,
      title: "Or browse partners",
      body: "See who's looking to practice and raise a hand to set up a mock.",
      href: "/browse",
      cta: "Browse requests",
      done: false,
    },
  ];
  return (
    <div className="mt-6 space-y-6">
      <Card className="animate-rise border-primary/30 bg-primary-soft">
        <h2 className="text-xl font-semibold tracking-tight text-foreground sm:text-2xl">
          Get started in three steps 👋
        </h2>
        <p className="mt-2 text-sm text-muted">
          IK Peer Mocks pairs you with peers for realistic practice interviews. Here&apos;s how to
          get going — it takes about five minutes.
        </p>
      </Card>

      <ol className="stagger space-y-3">
        {steps.map((s, idx) => (
          <li key={s.n} style={{ "--i": idx } as React.CSSProperties}>
            <Card className="flex items-start gap-4">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-on-primary">
                {s.n}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-foreground">{s.title}</h3>
                <p className="mt-1 text-sm text-muted">{s.body}</p>
                <Link href={s.href} className={`${buttonClasses("secondary", "sm")} mt-3`}>
                  {s.cta}
                </Link>
              </div>
            </Card>
          </li>
        ))}
      </ol>

      <p className="text-center text-sm text-muted">
        No pressure — practice at your own pace. You&apos;ve got this. 💪
      </p>
    </div>
  );
}
