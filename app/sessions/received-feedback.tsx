import { Card } from "@/components/ui/card";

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

function Stars({ rating }: { rating: number }) {
  return (
    <span className="text-conf-fair" aria-label={`${rating} out of 5`}>
      {"★".repeat(rating)}
      <span className="text-subtle">{"☆".repeat(5 - rating)}</span>
    </span>
  );
}

// The raw, as-written feedback. Isolated as its own component so a future
// moderation check (Agent 4) can gate it before it is shown — do NOT inline it.
function RawFeedback({ fb }: { fb: ReceivedFeedback }) {
  const rows: Array<[string, string | null]> = [
    ["What went well", fb.raw_strengths],
    ["Areas to improve", fb.raw_improvements],
    ["Specific advice", fb.raw_advice],
    ["Overall", fb.raw_overall],
  ];
  const any = rows.some(([, v]) => v && v.trim());
  return (
    <div className="mt-4 rounded-lg border border-border bg-surface-muted px-4 py-3">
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

export function ReceivedFeedbackCard({ fb }: { fb: ReceivedFeedback }) {
  return (
    <Card>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-foreground">
          Feedback from {fb.reviewer_name ?? "your peer"}
        </h2>
        <span className="text-base">
          <Stars rating={fb.rating} /> <span className="text-sm text-muted">({fb.rating}/5)</span>
        </span>
      </div>

      {/* Polished version */}
      {fb.polished_text ? (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Polished</p>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
            {fb.polished_text}
          </p>
        </div>
      ) : (
        <p className="mt-4 text-sm text-muted">
          A polished version isn&apos;t available — here&apos;s the feedback as written.
        </p>
      )}

      {/* Raw, as-written version (isolated for future moderation gating) */}
      <RawFeedback fb={fb} />
    </Card>
  );
}
