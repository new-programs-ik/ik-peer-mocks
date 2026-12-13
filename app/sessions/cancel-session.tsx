"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { cancelSession } from "./actions";
import { BLOCKED_MESSAGE } from "@/lib/moderation-message";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { tryAction, actionMessage } from "@/lib/safe-action";
import { InlineMessage } from "@/components/ui/inline-message";
import { HelpLink } from "@/components/ui/help-link";
import { RequiredMark } from "@/components/ui/field";
import { Reveal } from "@/components/motion/reveal";

const REASONS: Record<string, string> = {
  reason_required: "Please add a short reason.",
  not_cancellable: "This mock was just cancelled.",
  not_your_session: "This isn't your mock.",
  no_learner: "Please sign in again.",
  blocked: BLOCKED_MESSAGE,
};

// Quick-pick reasons; "Other" needs a note. The pick (plus any note) is sent as
// the cancel reason — the other person sees it, and it's moderated as before.
const PICKS = ["Schedule conflict", "Not feeling well", "Work emergency", "Need more prep time", "Other"];

export function CancelSession({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);

  const trimmed = note.trim();
  const reason =
    pick === "Other" ? trimmed : pick ? (trimmed ? `${pick} — ${trimmed}` : pick) : "";
  const ready = reason.length > 0;

  async function onConfirm() {
    if (!ready) return;
    setStatus("working");
    setMsg(null);
    const res = await tryAction(() => cancelSession(sessionId, reason));
    if (res && maybeConsentRedirect(res.reason)) return;
    if (res?.ok) {
      router.refresh(); // moves it to "Recently cancelled"
    } else {
      setStatus("error");
      setMsg(actionMessage(res, REASONS, "Couldn't cancel. Please try again."));
      if (res?.reason === "not_cancellable") router.refresh();
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-sm text-danger transition-opacity hover:opacity-80"
      >
        Cancel mock
      </button>
    );
  }

  return (
    <Reveal className="w-full">
    <div className="w-full rounded-md border border-border bg-surface-muted p-3">
      <p className="text-sm font-medium text-foreground">Cancel this mock?</p>
      <p className="mt-1 text-xs text-muted">
        Cancelling within 24 hours of the mock counts against your reliability. Your partner will
        see your reason. <HelpLink to="numbers">How reliability works</HelpLink>
      </p>
      <p className="mt-3 text-xs font-medium text-subtle">
        Reason<RequiredMark />
      </p>
      <div className="mt-1.5 flex flex-wrap gap-2" role="radiogroup" aria-label="Cancel reason" aria-required>
        {PICKS.map((p) => {
          const on = pick === p;
          return (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setPick(p)}
              className={cn(
                "rounded-md border px-3 py-1.5 text-sm font-medium transition-colors",
                on
                  ? "border-primary bg-primary text-on-primary"
                  : "border-border-strong bg-surface text-foreground hover:bg-surface",
              )}
            >
              {p}
            </button>
          );
        })}
      </div>
      {pick && (
        <>
          <label htmlFor={`cancel-note-${sessionId}`} className="mt-3 block text-xs font-medium text-subtle">
            {pick === "Other" ? (
              <>
                Tell them what happened<RequiredMark />
              </>
            ) : (
              "Add a note (optional)"
            )}
          </label>
          <textarea
            id={`cancel-note-${sessionId}`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            aria-required={pick === "Other" || undefined}
            placeholder={pick === "Other" ? "e.g. My interview got moved to that day" : "Anything they should know"}
            className="mt-1 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
          />
        </>
      )}
      {status === "error" && <InlineMessage className="mt-2">{msg}</InlineMessage>}
      <div className="mt-3 flex items-center gap-3">
        <Button variant="danger" size="sm" onClick={onConfirm} disabled={status === "working" || !ready}>
          {status === "working" ? "Cancelling…" : "Confirm cancellation"}
        </Button>
        <Button
          variant="subtle"
          size="sm"
          onClick={() => {
            setOpen(false);
            setMsg(null);
            setStatus("idle");
          }}
          disabled={status === "working"}
        >
          Keep mock
        </Button>
      </div>
    </div>
    </Reveal>
  );
}
