import Link from "next/link";
import { Card } from "@/components/ui/card";

export const metadata = { title: "Code of Conduct — IK Peer Mocks" };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-lg font-semibold text-foreground">{title}</h2>
      <div className="mt-2 space-y-3 text-sm leading-relaxed text-muted">{children}</div>
    </section>
  );
}

export default function CodeOfConductPage() {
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

      <h1 className="mt-4 font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
        Code of Conduct &amp; Terms
      </h1>
      <p className="mt-2 text-sm text-muted">
        Please read this before taking part. It explains how IK Peer Mocks works, what data is
        used, what we expect from you, and the privacy choices you control.
      </p>

      <Card className="mt-6">
        <Section title="What IK Peer Mocks is">
          <p>
            IK Peer Mocks pairs learners for practice (mock) interviews with each other. To find
            you good matches, your profile — your role and domain, skills/tech, years of
            experience, seniority, target companies, and a short AI-written summary — is shown to
            other learners who are looking for a practice partner. An AI assistant helps rank
            matches and polish written feedback, but every important action (booking, email,
            calendar, scoring) is handled by ordinary, predictable code, not AI.
          </p>
        </Section>

        <Section title="What data is used and shown">
          <p>
            We use the profile information you provide (and, if available, professional background)
            to match you. Sensitive attributes are never used, stored for matching, shown to peers,
            or sent to the AI — this includes salary, work-authorization status, gender, race, and
            veteran status.
          </p>
          <p>
            Other learners browsing for a partner see your professional profile and your
            reliability summary (below). They do not see your email until you are booked together.
          </p>
        </Section>

        <Section title="How sessions work">
          <p>
            A session is designed as 90 minutes — roughly 45 minutes each way, so you each
            interview the other. You post availability windows; a partner picks a start time, and
            the session is booked. We create a calendar event with a Google Meet link and email
            both of you. You can reschedule or cancel from the app.
          </p>
        </Section>

        <Section title="How we expect you to behave">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>Be respectful and professional at all times.</li>
            <li>Show up to sessions you confirm.</li>
            <li>
              Cancel or reschedule in good time. We expect at least <strong>24 hours&apos;</strong>{" "}
              notice; cancelling, withdrawing, or rescheduling late — or not showing up — lowers
              your reliability score.
            </li>
            <li>
              No harassment, hate, discrimination, threats, or sexual content. Honest, blunt
              feedback about interview performance is fine and encouraged — personal attacks are
              not.
            </li>
            <li>
              Don&apos;t share other people&apos;s information, and don&apos;t try to move
              off-platform or solicit personal contact details. Free text you write that another
              person will see is automatically screened, and content that crosses these lines is
              blocked.
            </li>
            <li>Give honest, specific, constructive feedback.</li>
          </ul>
        </Section>

        <Section title="Reliability score">
          <p>
            Your reliability score reflects how dependable you are as a partner. Completed sessions
            help it; no-shows, late cancellations, late withdrawals, and late reschedules lower it.
            The score (and a simple tier such as Excellent / Good / Mixed / Low, or “New” if you
            have no history yet) is shown to peers as part of matching. Newcomers start neutral and
            are never penalized just for being new.
          </p>
        </Section>

        <Section title="Feedback">
          <p>
            After a completed session you can leave your partner a rating and written feedback. An
            AI assistant polishes your written notes into a clear, constructive version. Your
            partner sees both the polished version and exactly what you wrote, plus your rating.
            Inappropriate content is screened and blocked before it is saved or shown.
          </p>
        </Section>

        <Section title="Your privacy choices">
          <p>You choose how you take part, and you can change this any time in Settings:</p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Participate with your name</strong> — normal use; your real name is shown to
              potential partners.
            </li>
            <li>
              <strong>Participate anonymously</strong> — you&apos;re still matchable and can do
              mocks, but while people are browsing you appear as a generic label (“IK Learner”)
              with your name hidden. Once a session is booked, your real name and email are shared
              with that one partner so you can meet (the calendar invite shows real names). This
              option requires accepting this Code of Conduct.
            </li>
            <li>
              <strong>Don&apos;t participate / leave</strong> — you&apos;re removed from matching.
              See your rights below.
            </li>
          </ul>
        </Section>

        <Section title="Your rights & deleting your data">
          <p>You can change your mode or delete your data at any time in Settings. Deletion is instant. First, any upcoming confirmed sessions are cancelled and your partners are notified. Then you choose one of:</p>
          <ul className="list-disc space-y-1.5 pl-5">
            <li>
              <strong>Anonymize &amp; leave</strong> — your identity (name, email, profile text) is
              erased and you&apos;re removed from matching, but a blank placeholder (“Former
              member”) remains so your past partners&apos; session and feedback records stay
              intact.
            </li>
            <li>
              <strong>Full erase</strong> — additionally deletes your personal profile and
              reliability data and scrubs your requests. Where data is shared with another person
              (a session you both attended), your side is anonymized rather than deleted so we
              don&apos;t destroy the other person&apos;s record.
            </li>
          </ul>
        </Section>

        <p className="mt-8 border-t border-border pt-4 text-xs text-subtle">
          This is the platform&apos;s current policy for the pilot. The wording is subject to
          Interview Kickstart review and may change.
        </p>
      </Card>
    </main>
  );
}
