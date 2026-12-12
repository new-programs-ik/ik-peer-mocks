"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { tryAction, actionMessage } from "@/lib/safe-action";
import { InlineMessage } from "@/components/ui/inline-message";
import { NOT_USEFUL_REASONS, type NotUsefulReason } from "@/lib/partner-quality";
import { submitPartnerReview } from "./actions";

// Private "was this partner useful?" check after a completed mock (0029). The
// partner never sees the answer; it shapes future suggestions and flags people
// for admin review.
export function PartnerCheck({ sessionId, peerName }: { sessionId: string; peerName: string | null }) {
  const router = useRouter();
  const name = peerName ?? "your partner";
  const [step, setStep] = useState<"ask" | "not_useful" | "done">("ask");
  const [reasons, setReasons] = useState<NotUsefulReason[]>([]);
  const [dontMatch, setDontMatch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(useful: boolean) {
    setBusy(true);
    setError(null);
    const res = await tryAction(() =>
      submitPartnerReview(sessionId, useful, useful ? [] : reasons, useful ? false : dontMatch),
    );
    setBusy(false);
    if (res && maybeConsentRedirect(res.reason)) return;
    if (res && (res.ok || res.reason === "already_answered")) {
      setStep("done");
      router.refresh();
    } else {
      setError(actionMessage(res, {}, "Couldn't save that. Please try again."));
    }
  }

  function toggle(r: NotUsefulReason) {
    setReasons((prev) => (prev.includes(r) ? prev.filter((x) => x !== r) : [...prev, r]));
  }

  if (step === "done") {
    return (
      <Card>
        <p className="text-sm text-muted">Thanks — only IK sees this.</p>
      </Card>
    );
  }

  return (
    <Card>
      <h2 className="text-base font-semibold text-foreground">Was {name} useful to practise with?</h2>
      <p className="mt-1 text-xs text-muted">
        Private — {name} never sees your answer. It helps us suggest better partners.
      </p>

      {step === "ask" ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" size="sm" disabled={busy} onClick={() => send(true)}>
            Yes, useful
          </Button>
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => setStep("not_useful")}>
            Not really
          </Button>
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-xs font-medium text-subtle">What went wrong? (optional, pick any)</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {NOT_USEFUL_REASONS.map((r) => {
              const on = reasons.includes(r.value);
              return (
                <button
                  key={r.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(r.value)}
                  className={cn(
                    "rounded-sm border px-2.5 py-1 text-xs font-medium transition-colors",
                    on
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border-strong text-muted hover:text-foreground",
                  )}
                >
                  {r.label}
                </button>
              );
            })}
          </div>
          <label className="mt-4 flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={dontMatch}
              onChange={(e) => setDontMatch(e.target.checked)}
              className="h-4 w-4 accent-[var(--primary)]"
            />
            Don&apos;t suggest {name} to me again
          </label>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button variant="primary" size="sm" disabled={busy} onClick={() => send(false)}>
              {busy ? "Saving…" : "Send"}
            </Button>
            <button
              type="button"
              onClick={() => setStep("ask")}
              disabled={busy}
              className="text-sm font-medium text-muted hover:text-foreground"
            >
              Back
            </button>
          </div>
        </div>
      )}
      <InlineMessage className="mt-3">{error}</InlineMessage>
    </Card>
  );
}
