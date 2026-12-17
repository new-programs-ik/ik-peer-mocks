"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { submitFeedback } from "./actions";
import { BLOCKED_MESSAGE } from "@/lib/moderation-message";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { tryAction, actionMessage } from "@/lib/safe-action";
import { InlineMessage } from "@/components/ui/inline-message";
import { RequiredMark, RequiredNote } from "@/components/ui/field";
import { HIRE_SIGNALS, SKILLS, rubricFor, type HireSignal, type SkillKey } from "@/lib/feedback-rubric";

// Plain words for the reasons the server can give.
const FEEDBACK_REASONS: Record<string, string> = {
  blocked: BLOCKED_MESSAGE,
  already_submitted: "You've already left a scorecard for this mock.",
  not_completed: "This mock isn't marked as finished yet. Try again in a few minutes.",
  invalid_rating: "Pick an overall rating from 1 to 5.",
  not_your_session: "This isn't your mock.",
};

const FIELD =
  "w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none transition-colors focus:border-primary focus:ring-2 focus:ring-primary/20";

// A row of 1–5 buttons. `label` names the group for screen readers.
function Scale({
  value,
  onChange,
  label,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
}) {
  return (
    <div className="flex gap-1.5" role="radiogroup" aria-label={label} aria-required>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} out of 5`}
          onClick={() => onChange(n)}
          className={cn(
            "num flex h-10 w-10 items-center justify-center rounded-md border text-base font-semibold transition-colors",
            value >= n
              ? "border-primary bg-primary text-on-primary"
              : "border-border-strong bg-surface text-muted hover:bg-surface-muted",
          )}
        >
          {n}
        </button>
      ))}
    </div>
  );
}

// "Leave feedback" scorecard for a participant of a completed session who
// hasn't reviewed their peer yet: overall 1–5, a 1–5 rating per skill (chosen
// from the session's interview types), an optional hire signal, and two short
// written boxes that the AI polishes into a report.
export function FeedbackForm({
  sessionId,
  peerName,
  interviewTypes,
}: {
  sessionId: string;
  peerName: string | null;
  interviewTypes: string[] | null;
}) {
  const router = useRouter();
  const skills = rubricFor(interviewTypes);
  const peer = peerName ?? "your partner";
  const [rating, setRating] = useState<number>(0);
  const [skillRatings, setSkillRatings] = useState<Partial<Record<SkillKey, number>>>({});
  const [hire, setHire] = useState<HireSignal | null>(null);
  const [strengths, setStrengths] = useState("");
  const [improvements, setImprovements] = useState("");
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);

  async function onSubmit() {
    if (rating < 1) {
      setStatus("error");
      setMsg("Pick an overall rating from 1 to 5.");
      return;
    }
    const missing = skills.filter((s) => !skillRatings[s]);
    if (missing.length > 0) {
      setStatus("error");
      setMsg(`Rate every skill — still missing: ${missing.map((s) => SKILLS[s].label).join(", ")}.`);
      return;
    }
    setStatus("working");
    setMsg(null);
    const res = await tryAction(() =>
      submitFeedback(sessionId, {
        rating,
        strengths: strengths.trim(),
        improvements: improvements.trim(),
        advice: "",
        overall: "",
        skillRatings,
        hireSignal: hire,
      }),
    );
    if (res && maybeConsentRedirect(res.reason)) return;
    if (res?.ok) router.refresh();
    else {
      // Nothing typed is cleared: the scorecard stays as it is for another try.
      setStatus("error");
      setMsg(actionMessage(res, FEEDBACK_REASONS, "Couldn't save your scorecard. Please try again."));
    }
  }

  return (
    <Card>
      {/* The top of the scorecard, for the page tour (the whole form is taller
          than a phone's screen). */}
      <div data-tour="mock-score">
      <h2 className="font-display text-xl font-semibold text-foreground">Scorecard for {peer}</h2>
      <p className="mt-1 text-sm text-muted">
        {peer} sees your scores and your notes, polished into a constructive report. Be specific and
        kind.
      </p>

      <RequiredNote className="mt-3" />

      <div className="mt-5">
        <p className="text-sm font-semibold text-foreground">
          Overall<RequiredMark />
        </p>
        <div className="mt-2">
          <Scale value={rating} onChange={setRating} label="Overall rating" />
        </div>
      </div>
      </div>

      <div className="mt-6 border-t border-border pt-5">
        <p className="text-sm font-semibold text-foreground">
          Skills<RequiredMark />
        </p>
        <p className="mt-0.5 text-xs text-subtle">1 = needs a lot of work · 3 = solid · 5 = excellent</p>
        <ul className="mt-3 space-y-4">
          {skills.map((s) => (
            <li key={s} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">{SKILLS[s].label}</p>
                <p className="text-xs text-subtle">{SKILLS[s].hint}</p>
              </div>
              <Scale
                value={skillRatings[s] ?? 0}
                onChange={(n) => setSkillRatings((r) => ({ ...r, [s]: n }))}
                label={SKILLS[s].label}
              />
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-6 border-t border-border pt-5">
        <p className="text-sm font-semibold text-foreground">Would you hire them for this round?</p>
        <p className="mt-0.5 text-xs text-subtle">Optional — as if you were the interviewer.</p>
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label="Hire signal">
          {HIRE_SIGNALS.map((h) => {
            const on = hire === h.value;
            return (
              <button
                key={h.value}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setHire(on ? null : h.value)}
                className={cn(
                  "rounded-md border px-3 py-2 text-sm font-medium transition-colors",
                  on
                    ? "border-primary bg-primary text-on-primary"
                    : "border-border-strong bg-surface text-foreground hover:bg-surface-muted",
                )}
              >
                {h.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-6 space-y-4 border-t border-border pt-5">
        <div>
          <label htmlFor="fb-strengths" className="text-sm font-semibold text-foreground">
            What went well
          </label>
          <textarea
            id="fb-strengths"
            rows={3}
            value={strengths}
            onChange={(e) => setStrengths(e.target.value)}
            placeholder="e.g. Asked good clarifying questions before designing; clean API."
            className={cn(FIELD, "mt-1.5")}
          />
        </div>
        <div>
          <label htmlFor="fb-improve" className="text-sm font-semibold text-foreground">
            What to work on next
          </label>
          <textarea
            id="fb-improve"
            rows={3}
            value={improvements}
            onChange={(e) => setImprovements(e.target.value)}
            placeholder="e.g. Timebox each section; test edge cases before saying done."
            className={cn(FIELD, "mt-1.5")}
          />
        </div>
      </div>

      <p className="mt-5 text-xs text-subtle">
        Check it over first: a scorecard can&apos;t be changed after you send it.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <Button variant="primary" onClick={onSubmit} disabled={status === "working"}>
          {status === "working" ? "Sending…" : "Submit scorecard"}
        </Button>
        {status === "error" && <InlineMessage>{msg}</InlineMessage>}
      </div>
    </Card>
  );
}
