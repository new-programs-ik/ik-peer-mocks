"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { cancelSession } from "./actions";
import { BLOCKED_MESSAGE } from "@/lib/moderation-message";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { RequiredMark } from "@/components/ui/field";

const REASONS: Record<string, string> = {
  reason_required: "Please add a short reason.",
  not_cancellable: "This session was just cancelled.",
  not_your_session: "This isn't your session.",
  no_learner: "Please sign in again.",
  blocked: BLOCKED_MESSAGE,
};

export function CancelSession({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);

  async function onConfirm() {
    if (!reason.trim()) return;
    setStatus("working");
    setMsg(null);
    const res = await cancelSession(sessionId, reason.trim());
    if (maybeConsentRedirect(res.reason)) return;
    if (res.ok) {
      router.refresh(); // moves it to "Recently cancelled"
    } else {
      setStatus("error");
      setMsg(REASONS[res.reason ?? ""] ?? res.message ?? "Couldn't cancel.");
      if (res.reason === "not_cancellable") router.refresh();
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-sm text-danger transition-opacity hover:opacity-80"
      >
        Cancel session
      </button>
    );
  }

  return (
    <div className="mt-3 rounded-lg border border-border bg-surface-muted p-3">
      <p className="text-sm font-medium text-foreground">Cancel this session?</p>
      <p className="mt-1 text-xs text-muted">
        Cancelling within 24 hours of the session may affect your reliability (once
        reliability scoring is live). Please add a short reason — the other person will see it.
      </p>
      <label htmlFor="cancel-reason" className="mt-2 block text-xs font-medium text-subtle">
        Reason<RequiredMark />
      </label>
      <textarea
        id="cancel-reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        rows={2}
        aria-required
        placeholder="e.g. Something came up at work"
        className="mt-1 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-ring"
      />
      {status === "error" && msg && <p className="mt-2 text-sm text-danger">{msg}</p>}
      <div className="mt-3 flex items-center gap-3">
        <Button
          variant="primary"
          size="sm"
          onClick={onConfirm}
          disabled={status === "working" || !reason.trim()}
        >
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
          Keep session
        </Button>
      </div>
    </div>
  );
}
