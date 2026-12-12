"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { reportSessionOutcome } from "./actions";
import { NOTE_REMOVED_MESSAGE } from "@/lib/moderation-message";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { tryAction, actionMessage } from "@/lib/safe-action";
import { InlineMessage } from "@/components/ui/inline-message";
import { ConfirmInline } from "@/components/ui/confirm-inline";

// Plain words for the reasons the server can give.
const OUTCOME_REASONS: Record<string, string> = {
  too_early: "This mock hasn't ended yet. You can say how it went once it's over.",
  not_reportable: "This mock was cancelled, so there's nothing to report.",
  not_your_session: "This isn't your mock.",
};

// "How did this go?" prompt for a session whose time has passed. Once an
// outcome is on record (`reported`) it collapses to a quiet "Report a
// different outcome" link — the other person can still report, and
// conflicting no-show reports cancel out.
export function OutcomeReporter({
  sessionId,
  reported = false,
  peerName,
}: {
  sessionId: string;
  reported?: boolean;
  peerName?: string | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "other" | "collapsed">(reported ? "collapsed" : "idle");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // A no-show weighs heavily on the other person, so it is asked for twice.
  const [confirmingNoShow, setConfirmingNoShow] = useState(false);

  async function report(outcome: "happened" | "no_show" | "other") {
    setStatus("working");
    setMsg(null);
    setNotice(null);
    const res = await tryAction(() => reportSessionOutcome(sessionId, outcome, note.trim()));
    if (res && maybeConsentRedirect(res.reason)) return;
    if (res?.ok) {
      // router.refresh() keeps this client component mounted, so the soft notice
      // survives the server re-render.
      if (res.noteRemoved) setNotice(NOTE_REMOVED_MESSAGE);
      setStatus("idle");
      setConfirmingNoShow(false);
      setMode("collapsed");
      router.refresh();
    } else {
      setStatus("error");
      setMsg(actionMessage(res, OUTCOME_REASONS, "Couldn't save that. Please try again."));
    }
  }

  if (mode === "collapsed") {
    return (
      <div className="px-1">
        <button
          type="button"
          onClick={() => setMode("idle")}
          className="text-sm font-medium text-subtle underline decoration-border-strong underline-offset-4 hover:text-foreground"
        >
          Something not right? Report a different outcome
        </button>
        {notice && <p className="mt-2 text-sm text-muted">{notice}</p>}
      </div>
    );
  }

  return (
    <Card>
      <p className="font-display text-lg font-semibold text-foreground">How did this go?</p>
      <p className="mt-1 text-xs text-muted">
        Your answer keeps reliability fair. Conflicting no-show reports cancel out — neither
        person is penalized.
      </p>

      {mode === "other" ? (
        <div className="mt-3">
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={2}
            placeholder="What happened? (optional)"
            className="w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-primary/30"
          />
          <div className="mt-2 flex items-center gap-3">
            <Button variant="primary" size="sm" onClick={() => report("other")} disabled={status === "working"}>
              {status === "working" ? "Saving…" : "Submit"}
            </Button>
            <Button variant="subtle" size="sm" onClick={() => setMode("idle")} disabled={status === "working"}>
              Back
            </Button>
          </div>
        </div>
      ) : confirmingNoShow ? (
        <div className="mt-3">
          <ConfirmInline
            title={`Report that ${peerName ?? "your partner"} didn't show up?`}
            body="A no-show counts heavily against their reliability. If they report the same about you, the two reports cancel out and neither of you is penalised."
            confirmLabel="Yes, they didn't show"
            busyLabel="Saving…"
            cancelLabel="Go back"
            busy={status === "working"}
            error={status === "error" ? msg : null}
            onConfirm={() => report("no_show")}
            onCancel={() => {
              setConfirmingNoShow(false);
              setStatus("idle");
              setMsg(null);
            }}
          />
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" size="sm" onClick={() => report("happened")} disabled={status === "working"}>
            It happened
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setStatus("idle");
              setMsg(null);
              setConfirmingNoShow(true);
            }}
            disabled={status === "working"}
          >
            The other person didn&apos;t show
          </Button>
          <Button variant="subtle" size="sm" onClick={() => setMode("other")} disabled={status === "working"}>
            It didn&apos;t happen / other
          </Button>
        </div>
      )}

      {status === "error" && !confirmingNoShow && <InlineMessage className="mt-2">{msg}</InlineMessage>}
      {notice && <p className="mt-2 text-sm text-muted">{notice}</p>}
    </Card>
  );
}
