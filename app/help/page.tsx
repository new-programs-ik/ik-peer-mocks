import Link from "next/link";
import { HelpPicture } from "./help-picture";
import type { TourPicture } from "@/lib/tours";
import { createClient } from "@/utils/supabase/server";
import { buttonClasses } from "@/components/ui/button";
import { PageContainer } from "@/components/ui/page";
import { Wordmark } from "@/components/nav/app-shell";
import { ThemeToggle } from "@/components/nav/theme-toggle";
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from "@/lib/support";
import { SendFeedbackButton } from "@/components/feedback/send-feedback-button";
import { OpenLinkedAnswer } from "./open-linked-answer";
import { SmoothDetails } from "@/components/motion/smooth-details";

// Public help page: how the product works for learners, plus a "Behind the
// scenes" section on the AI helpers and safeguards (also used to explain the
// pilot to leadership). Readable signed out. Every rule stated here mirrors the
// code — keep it in sync when a rule changes (reliability weights: migration
// 0019; request limits: app/request/availability.ts + 0011; matching:
// lib/matching; moderation: lib/agents/moderation).

export const metadata = { title: "Help — IK Peer Mocks" };

const CONTENTS = [
  { id: "how", label: "How it works" },
  { id: "numbers", label: "Your numbers" },
  { id: "faq", label: "FAQ" },
  { id: "behind", label: "Behind the scenes" },
  { id: "contact", label: "Contact" },
];

const STEPS: { n: string; title: string; picture: TourPicture; body: string }[] = [
  {
    n: "01",
    title: "Set up your profile",
    picture: "profile",
    body: "Your role, level, experience and skills decide who you're matched with. You choose whether peers see your name or you stay anonymous until a mock is booked.",
  },
  {
    n: "02",
    title: "Post a request — or browse",
    picture: "post",
    body: "Say what you want to practice (the interview types follow your role, from coding and system design to product sense and agentic AI) and add 1–5 free times. Or browse peers' open requests and raise a hand on one.",
  },
  {
    n: "03",
    title: "Get matched",
    picture: "fit",
    body: "The app suggests your best-fit partners with a match score and a one-line reason. Invite the ones you like; they pick a 90-minute start inside one of your free times.",
  },
  {
    n: "04",
    title: "Book and practice",
    picture: "swap",
    body: "When a mock is confirmed you both get an email and a Google Calendar invite with a Meet link. Each mock is 90 minutes, so you can each take a turn as the interviewer.",
  },
  {
    n: "05",
    title: "Trade scorecards",
    picture: "score",
    body: "Afterwards you rate each other on the skills that round tests, say whether you'd hire, and write what went well and what to work on next. The AI turns the notes into a clear report.",
  },
];

const TIERS = [
  { tier: "Excellent", range: "85–100", meaning: "Shows up and rarely cancels late" },
  { tier: "Good", range: "65–84", meaning: "Mostly on time, a few late changes" },
  { tier: "Mixed", range: "40–64", meaning: "Some late cancels or a no-show" },
  { tier: "Low", range: "Below 40", meaning: "Frequent late cancels or no-shows" },
  { tier: "New", range: "—", meaning: "No history yet — never counts against you" },
];

const LATE_CHANGES = [
  { what: "Not showing up", points: "−35" },
  { what: "Cancelling within 24 hours", points: "−20" },
  { what: "Moving a mock within 24 hours", points: "−8" },
  { what: "Changing your request's times within 24 hours", points: "−6" },
  { what: "Withdrawing an invitation or a raised hand within 24 hours", points: "−6" },
  { what: "Each finished mock", points: "+2 (up to +20)" },
];

// `id` lets other screens link straight to one answer (/help#faq-requests).
const FAQ: { q: string; a: React.ReactNode; id?: string }[] = [
  {
    q: "Which time zone are times shown in?",
    a: "Always your own. The pilot covers India (IST) and the US (Pacific, Mountain, Arizona, Central and Eastern). Your partner sees the same mock in their time zone, and the mock's page shows both.",
  },
  {
    id: "faq-requests",
    q: "How many requests can I have open?",
    a: "Up to 3 at a time. Each request stays open for 7 days, or until its last free time ends if that is later, and can be booked by 1–3 different people (you choose). Once it expires it stops counting towards your 3. You can delete a request that was never booked; once it has had a booking, use “Close request” instead — no one new can book it, and mocks already booked stay booked.",
  },
  {
    id: "faq-free-times",
    q: "What are the rules for free times?",
    a: "Add 1 to 5 free times, up to 7 days ahead. Pick a day, then morning, afternoon, evening or night, or choose another start and how long you are free (at least 90 minutes, because a mock is 90 minutes). A free time can run past midnight. Whoever books picks a 90-minute start inside it, on the half hour. One free time becomes one booking.",
  },
  {
    q: "Who sees my name and LinkedIn?",
    a: "In named mode, peers see your name, role and LinkedIn in suggestions and on Browse. In anonymous mode you appear as “IK Learner” with no LinkedIn until a mock is booked — then your partner sees your name. Switch any time in Settings.",
  },
  {
    id: "faq-suggestions",
    q: "How do suggestions work?",
    a: "First, simple rules remove anyone who can't be matched (yourself, people outside your country if you said so, people who've left or can't be reached). The rest are scored on role and domain (the biggest factor), skills, seniority, target company, language and a small reliability bonus. The AI then re-ranks the top 12 and explains its top 5. Tap “Show next 5” to see up to 15. IK pilot partners in your request's role are shown first (up to 3 per batch).",
  },
  {
    q: "Who are “IK pilot partners”?",
    a: "Learners picked by the IK team as reliable, well-prepared practice partners for this pilot. They're shown first in suggestions for requests in their role, with a badge. Everyone else is still suggested as usual.",
  },
  {
    q: "What if a partner wasn't useful to practice with?",
    a: "After a completed mock, its page asks privately whether your partner was useful. Your partner never sees your answer. You can say why, and choose not to be suggested to each other again. People several partners found not useful rank lower in suggestions and are reviewed by the IK team.",
  },
  {
    q: "What's a cohort?",
    a: "A group IK invites together — for example an alumni batch. You join through a cohort's join link and you're in one cohort at a time. Suggestions show people in your request's role first: your cohort, then other members, then people from IK's list who haven't joined yet (marked “Hasn't joined yet”). Browse shows your cohort's requests first.",
  },
  {
    q: "How do I invite classmates?",
    a: "If you're in a cohort, use “Invite classmates” on Home or in Settings: copy your personal link, or email up to 10 people a day. Anyone who joins through it lands in your cohort.",
  },
  {
    q: "Can I take back an invitation or a raised hand?",
    a: "Yes, while it is still waiting for an answer. Withdraw an invitation from that person's card under “View suggestions” on My Requests, and a raised hand from the request's card on Browse. Doing it within 24 hours of the time involved counts against your reliability. Declining an invitation is final: you can't be invited to that request again or raise a hand on it, so the app asks you to confirm first.",
  },
  {
    id: "faq-move-cancel",
    q: "Can I move (reschedule) or cancel a mock?",
    a: "Yes, from the mock's page under “Change of plans?”. A new time needs your partner to confirm. Cancelling asks for a quick reason, which your partner sees. Doing either within 24 hours of the mock counts against your reliability. If your partner cancels, your request opens again so someone else can book that time; if you cancel a mock on your own request, the request doesn't reopen. Once a mock's time has passed these options go away and the page asks how it went.",
  },
  {
    q: "What if my partner doesn't show up?",
    a: "After the mock's time, its page asks “How did this go?”. Report a no-show there (you'll be asked to confirm). If you both report each other, it's treated as a dispute: neither of you is penalised, and an admin can review it.",
  },
  {
    q: "I didn't get the invitation email or the Meet link.",
    a: `Check spam for mail from ${SUPPORT_EMAIL}. The Meet link is always on the mock's page too; if it's missing, use “Create calendar invite” there.`,
  },
  {
    q: "Is anything I write checked?",
    a: "Yes. Request notes, scorecard notes, cancel reasons and outcome notes are screened for harassment, hate, threats, sexual content, spam and sharing contact details to take things off-platform. Honest, blunt interview feedback is allowed. If something is blocked you're asked to rephrase before it's saved (an optional note is simply left out).",
  },
  {
    q: "How do I leave or delete my data?",
    a: "Settings → Danger zone. Choose to anonymise your account (your history stays, without your name) or erase it. Either way, booked mocks are cancelled and your partners are told.",
  },
  {
    q: "What's expected of me?",
    a: (
      <>
        Turn up on time, be respectful, give specific and kind feedback, and keep things on the platform.{" "}
        <Link href="/code-of-conduct" className="font-semibold text-primary hover:underline">
          Read the Code of Conduct
        </Link>
        .
      </>
    ),
  },
];

const AGENTS = [
  {
    name: "Profile summary",
    what: "Reads a learner's profile and writes a one-line summary, their seniority and specialties, so partners can see who they're practicing with.",
    guard: "Uses only what the learner entered; their own role choices always win.",
  },
  {
    name: "Matching",
    what: "Re-ranks the 12 best rule-based candidates into a top 5, with a short reason for each.",
    guard: "Can only pick from that shortlist. Final score is half rules, half AI. If the AI fails, the rule-based ranking is used.",
  },
  {
    name: "Feedback polish",
    what: "Turns a partner's rough scorecard notes into a clear, constructive report.",
    guard: "Never adds anything that wasn't written. The original notes are always shown next to it.",
  },
  {
    name: "Moderation",
    what: "Screens every free-text field before it is saved or shown.",
    guard: "Blocks abuse and off-platform contact; allows blunt feedback. Every check is logged for admins — including the rare times the AI is unavailable and text is let through.",
  },
];

const SAFEGUARDS = [
  "AI never books, cancels or emails anyone, and never sets reliability — those run on fixed rules.",
  "Every AI answer is checked against a strict format; if it doesn't fit, the app retries once and then falls back safely (a rule-based answer, or the original text).",
  "Sensitive data — salary, visa or work authorisation, gender, race, veteran status — is never collected, stored or shown to the AI.",
  "Each learner can only see their own data. Partners see just what's needed for a mock; admins see more, and every admin view is logged.",
  "All times are stored in one universal clock (UTC) and shown in each person's own time zone.",
  "Partner quality: IK hand-picks pilot partners per role, and private “was this partner useful?” checks after each mock lower repeat poor partners in suggestions and flag them for review.",
];

export default async function HelpPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <>
      {!user && (
        <header className="flex h-14 items-center justify-between bg-sidebar px-4 sm:px-8">
          <Link href="/" aria-label="IK Peer Mocks">
            <Wordmark />
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Link href="/" className="text-sm font-semibold text-white hover:underline">
              Sign in
            </Link>
          </div>
        </header>
      )}

      <PageContainer>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">Help</p>
        <h1 className="mt-1 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          How IK Peer Mocks works
        </h1>
        <p className="mt-2 max-w-2xl text-muted">
          Practice interviews with IK peers, matched to your role, level and time zone. Here&apos;s everything you
          need to know — from posting your first request to what the AI does behind the scenes.
        </p>
        {/* Signed in only: the form sits in the app frame, which a visitor doesn't have. */}
        {user && (
          <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-muted">
            Have an idea, or found something wrong?
            <SendFeedbackButton variant="button" />
          </p>
        )}

        <nav aria-label="On this page" className="mt-6 flex flex-wrap gap-2">
          {CONTENTS.map((c) => (
            <a
              key={c.id}
              href={`#${c.id}`}
              className="rounded-md border border-border-strong px-3 py-1.5 text-sm font-medium text-foreground transition-colors hover:border-primary hover:text-primary"
            >
              {c.label}
            </a>
          ))}
        </nav>

        {/* 1 — How it works */}
        <section id="how" className="mt-14 scroll-mt-20">
          <SectionHead eyebrow="The loop" title="How it works, in 5 steps" />
          <ol className="mt-6 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n} className="border-t-2 border-foreground pt-3">
                <span className="num block text-4xl font-semibold text-primary">{s.n}</span>
                <h3 className="mt-3 font-display text-lg font-semibold text-foreground">{s.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-muted">{s.body}</p>
                <div className="mt-4">
                  <HelpPicture name={s.picture} />
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* 2 — Your numbers */}
        <section id="numbers" className="mt-16 scroll-mt-20">
          <SectionHead eyebrow="Your training" title="What the numbers on Home mean" />
          <dl className="mt-6 grid gap-x-8 gap-y-6 sm:grid-cols-3">
            <Def term="Mocks done" desc="Every mock that has finished, in total." />
            <Def term="Average rating" desc="The average of the overall 1–5 ratings partners have given you." />
            <Def term="Weeks in a row" desc="How many weeks running you've done at least one mock (this week still counts until it's over)." />
          </dl>

          <div className="mt-10 grid gap-10 lg:grid-cols-2">
            <div>
              <h3 className="font-display text-lg font-semibold text-foreground">Reliability</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Shows partners whether you can be counted on. Everyone with a history starts at 100; late changes
                and no-shows take points off, and finished mocks add a little back. It&apos;s a small factor in
                matching, and newcomers are never penalised for having no history.
              </p>
              <table className="mt-4 w-full text-sm">
                <tbody className="divide-y divide-border border-y border-border">
                  {LATE_CHANGES.map((r) => (
                    <tr key={r.what}>
                      <td className="py-2 pr-4 text-foreground">{r.what}</td>
                      <td className="num py-2 text-right font-semibold text-foreground">{r.points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div>
              <h3 className="font-display text-lg font-semibold text-foreground">Reliability levels</h3>
              <ul className="mt-4 divide-y divide-border border-y border-border">
                {TIERS.map((t) => (
                  <li key={t.tier} className="flex items-baseline gap-4 py-2.5">
                    <span className="w-24 shrink-0 font-semibold text-foreground">{t.tier}</span>
                    <span className="num w-20 shrink-0 text-sm text-subtle">{t.range}</span>
                    <span className="text-sm text-muted">{t.meaning}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* 3 — FAQ */}
        <OpenLinkedAnswer />
        <SmoothDetails />
        <section id="faq" className="mt-16 scroll-mt-20">
          <SectionHead eyebrow="Questions" title="Frequently asked" />
          <div className="mt-6 divide-y divide-border border-y border-border">
            {FAQ.map((f) => (
              <details key={f.q} id={f.id} data-smooth className="scroll-mt-20 py-1">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-3 font-medium text-foreground [&::-webkit-details-marker]:hidden">
                  {f.q}
                  <span className="faq-mark text-xl leading-none text-subtle" aria-hidden="true">
                    +
                  </span>
                </summary>
                {/* The outer element is the one that slides (SmoothDetails). */}
                <div data-smooth-body>
                  <div className="pb-4 pr-8 text-sm leading-relaxed text-muted">{f.a}</div>
                </div>
              </details>
            ))}
          </div>
        </section>

        {/* 4 — Behind the scenes */}
        <section id="behind" className="mt-16 scroll-mt-20">
          <SectionHead eyebrow="Behind the scenes" title="Where AI helps — and where it doesn't" />
          <p className="mt-2 max-w-2xl text-muted">
            AI is used only where judgement helps: summarising, ranking, polishing and screening. Anything that
            must be exact — sign-in, bookings, emails, calendar invites, reliability — runs on fixed rules.
          </p>
          <ul className="mt-6 grid gap-4 sm:grid-cols-2">
            {AGENTS.map((a) => (
              <li key={a.name} className="rounded-md border border-border bg-surface p-5">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">AI helper</p>
                <h3 className="mt-1 font-display text-lg font-semibold text-foreground">{a.name}</h3>
                <p className="mt-1 text-sm leading-relaxed text-foreground">{a.what}</p>
                <p className="mt-3 border-t border-border pt-3 text-sm leading-relaxed text-muted">
                  <span className="font-semibold text-foreground">Guardrail: </span>
                  {a.guard}
                </p>
              </li>
            ))}
          </ul>

          <h3 className="mt-10 font-display text-lg font-semibold text-foreground">Safeguards built in</h3>
          <ul className="mt-3 divide-y divide-border border-y border-border">
            {SAFEGUARDS.map((s, i) => (
              <li key={i} className="flex gap-4 py-3 text-sm leading-relaxed text-foreground">
                <span className="num w-6 shrink-0 font-semibold text-primary">{String(i + 1).padStart(2, "0")}</span>
                {s}
              </li>
            ))}
          </ul>
        </section>

        {/* 5 — Contact */}
        <section id="contact" className="mt-16 scroll-mt-20">
          <SectionHead eyebrow="Contact" title="Still stuck?" />
          <p className="mt-2 max-w-2xl text-muted">
            Email{" "}
            <a href={SUPPORT_MAILTO} className="font-semibold text-primary hover:underline">
              {SUPPORT_EMAIL}
            </a>{" "}
            and the IK programs team will help. Say what you were trying to do; if a page showed an error, include
            the reference code printed on it.
          </p>
        </section>

        {/* Next step */}
        <section className="mt-16 flex flex-wrap items-center justify-between gap-4 border-t-2 border-foreground pt-6">
          <p className="font-display text-xl font-semibold text-foreground">Ready for your next mock?</p>
          {user ? (
            <div className="flex flex-wrap gap-3">
              <Link href="/request/new" className={buttonClasses("primary", "md")}>
                Post a request
              </Link>
              <Link href="/browse" className={buttonClasses("secondary", "md")}>
                Browse open requests
              </Link>
            </div>
          ) : (
            <Link href="/" className={buttonClasses("primary", "md")}>
              Sign in to start
            </Link>
          )}
        </section>
      </PageContainer>
    </>
  );
}

function SectionHead({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-subtle">{eyebrow}</p>
      <h2 className="mt-1 font-display text-2xl font-semibold tracking-tight text-foreground">{title}</h2>
    </div>
  );
}

function Def({ term, desc }: { term: string; desc: string }) {
  return (
    <div className="border-t-2 border-foreground pt-3">
      <dt className="font-display text-lg font-semibold text-foreground">{term}</dt>
      <dd className="mt-1 text-sm leading-relaxed text-muted">{desc}</dd>
    </div>
  );
}
