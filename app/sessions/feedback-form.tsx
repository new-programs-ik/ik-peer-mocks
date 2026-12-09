"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { submitFeedback } from "./actions";
import { BLOCKED_MESSAGE } from "@/lib/moderation-message";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { RequiredMark, RequiredNote } from "@/components/ui/field";

const FIELD =
  "w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-ring";

// "Leave feedback" form, shown to a participant of a completed session who
// hasn't reviewed their peer yet. Saves a 1-5 rating + four written fields.
export function FeedbackForm({ sessionId, peerName }: { sessionId: string; peerName: string | null }) {
  const router = useRouter();
  const [rating, setRating] = useState<number>(0);
  const [strengths, setStrengths] = useState("");
  const [improvements, setImprovements] = useState("");
  const [advice, setAdvice] = useState("");
  const [overall, setOverall] = useState("");
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);

  async function onSubmit() {
    if (rating < 1) {
      setStatus("error");
      setMsg("Please pick a rating from 1 to 5.");
      return;
    }
    setStatus("working");
    setMsg(null);
    const res = await submitFeedback(sessionId, {
      rating,
      strengths: strengths.trim(),
      improvements: improvements.trim(),
      advice: advice.trim(),
      overall: overall.trim(),
    });
    if (maybeConsentRedirect(res.reason)) return;
    if (res.ok) router.refresh();
    else {
      setStatus("error");
      setMsg(
        res.reason === "blocked"
          ? BLOCKED_MESSAGE
          : res.reason === "already_submitted"
            ? "You've already left feedback for this session."
            : res.message ?? "Couldn't save your feedback — please try again.",
      );
    }
  }

  return (
    <Card>
      <h2 className="text-base font-semibold text-foreground">
        Leave feedback for {peerName ?? "your peer"}
      </h2>
      <p className="mt-1 text-sm text-muted">
        Your written notes are polished into a constructive report for {peerName ?? "your peer"}.
        They&apos;ll see your rating and the feedback. Be specific and kind.
      </p>

      <RequiredNote className="mt-3" />

      <div className="mt-4">
        <label className="text-xs font-medium text-subtle">
          Overall rating<RequiredMark />
        </label>
        <div className="mt-1.5 flex gap-2" role="radiogroup" aria-label="Overall rating" aria-required>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              onClick={() => setRating(n)}
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-md border text-sm font-semibold transition-colors",
                rating >= n
                  ? "border-primary bg-primary text-on-primary"
                  : "border-border-strong bg-surface text-muted hover:bg-surface-muted",
              )}
            >
              {n}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 space-y-3">
        <div>
          <label className="text-xs font-medium text-subtle">What went well (strengths)</label>
          <textarea rows={2} value={strengths} onChange={(e) => setStrengths(e.target.value)} className={cn(FIELD, "mt-1")} />
        </div>
        <div>
          <label className="text-xs font-medium text-subtle">Areas to improve</label>
          <textarea rows={2} value={improvements} onChange={(e) => setImprovements(e.target.value)} className={cn(FIELD, "mt-1")} />
        </div>
        <div>
          <label className="text-xs font-medium text-subtle">Specific advice</label>
          <textarea rows={2} value={advice} onChange={(e) => setAdvice(e.target.value)} className={cn(FIELD, "mt-1")} />
        </div>
        <div>
          <label className="text-xs font-medium text-subtle">Overall comments</label>
          <textarea rows={2} value={overall} onChange={(e) => setOverall(e.target.value)} className={cn(FIELD, "mt-1")} />
        </div>
      </div>

      <div className="mt-4 flex items-center gap-3">
        <Button variant="primary" size="sm" onClick={onSubmit} disabled={status === "working"}>
          {status === "working" ? "Sending…" : "Submit feedback"}
        </Button>
        {status === "error" && msg && <span className="text-sm text-danger">{msg}</span>}
      </div>
    </Card>
  );
}
