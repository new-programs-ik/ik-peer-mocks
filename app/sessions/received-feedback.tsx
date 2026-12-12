import { Card } from "@/components/ui/card";
import { SKILLS, SKILL_KEYS, hireSignalLabel, type SkillKey } from "@/lib/feedback-rubric";

// The feedback addressed TO the viewer, as returned by get_session_feedback.
export type ReceivedFeedback = {
  rating: number;
  raw_strengths: string | null;
  raw_improvements: string | null;
  raw_advice: string | null;
  raw_overall: string | null;
  polished_text: string | null;
  polish_status: "ai" | "fallback" | null;
  reviewer_name: string | null;
};

// Scorecard fields (0027), read straight from the feedback row (reviewer +
// recipient can read it under the feedback_select_party policy). Null for
// feedback left before the scorecard existed.
export type ReceivedScorecard = {
  skill_ratings: Partial<Record<SkillKey, number>> | null;
  hire_signal: string | null;
};

// The raw, as-written feedback. Isolated as its own component so a future
// moderation check (Agent 4) can gate it before it is shown — do NOT inline it.
function RawFeedback({ fb }: { fb: ReceivedFeedback }) {
  const rows: Array<[string, string | null]> = [
    ["What went well", fb.raw_strengths],
    ["What to work on next", fb.raw_improvements],
    ["Specific advice", fb.raw_advice], // older feedback only
    ["Overall", fb.raw_overall], // older feedback only
  ];
  const any = rows.some(([, v]) => v && v.trim());
  return (
    <div className="mt-4 rounded-md border border-border bg-surface-muted px-4 py-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-subtle">As written</p>
      {any ? (
        <dl className="mt-2 space-y-2 text-sm">
          {rows.map(([label, value]) =>
            value && value.trim() ? (
              <div key={label}>
                <dt className="text-xs font-medium text-subtle">{label}</dt>
                <dd className="whitespace-pre-wrap text-foreground">{value}</dd>
              </div>
            ) : null,
          )}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-muted">No written comments were left.</p>
      )}
    </div>
  );
}

// One skill: label, five segments filled up to the score, and the number.
function SkillBar({ skill, score }: { skill: SkillKey; score: number }) {
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[12rem_minmax(0,1fr)_2rem]">
      <span className="text-sm font-medium text-foreground">{SKILLS[skill].label}</span>
      <span className="col-span-2 row-start-2 flex gap-1 sm:col-span-1 sm:row-start-auto" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={`h-2 flex-1 rounded-sm ${n <= score ? "bg-primary" : "bg-border"}`} />
        ))}
      </span>
      <span className="num text-right text-lg font-semibold text-foreground" aria-label={`${score} out of 5`}>
        {score}
      </span>
    </li>
  );
}

export function ReceivedFeedbackCard({
  fb,
  scorecard,
}: {
  fb: ReceivedFeedback;
  scorecard?: ReceivedScorecard | null;
}) {
  const skills = SKILL_KEYS.filter((k) => typeof scorecard?.skill_ratings?.[k] === "number");
  const hire = hireSignalLabel(scorecard?.hire_signal);
  const positive = scorecard?.hire_signal === "yes" || scorecard?.hire_signal === "strong_yes";

  return (
    <Card>
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Scorecard</p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-foreground">
            From {fb.reviewer_name ?? "your partner"}
          </h2>
          {hire && (
            <p className="mt-2 text-sm text-muted">
              Would hire for this round:{" "}
              <span
                className={`rounded-sm px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${
                  positive ? "bg-primary-soft text-primary" : "bg-surface-muted text-muted"
                }`}
              >
                {hire}
              </span>
            </p>
          )}
        </div>
        <div className="shrink-0 text-right leading-none">
          <span className="num text-5xl font-semibold text-foreground">{fb.rating}</span>
          <span className="num text-xl font-semibold text-subtle">/5</span>
          <span className="mt-1.5 block text-xs font-medium text-muted">overall</span>
        </div>
      </div>

      {skills.length > 0 && (
        <ul className="mt-5 space-y-3 border-t border-border pt-4">
          {skills.map((k) => (
            <SkillBar key={k} skill={k} score={scorecard!.skill_ratings![k]!} />
          ))}
        </ul>
      )}

      {/* Polished version */}
      <div className="mt-5 border-t border-border pt-4">
        {fb.polished_text ? (
          <>
            <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Polished</p>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground">{fb.polished_text}</p>
          </>
        ) : (
          <p className="text-sm text-muted">A polished version isn&apos;t available — here&apos;s the feedback as written.</p>
        )}
      </div>

      {/* Raw, as-written version (isolated for future moderation gating) */}
      <RawFeedback fb={fb} />
    </Card>
  );
}
