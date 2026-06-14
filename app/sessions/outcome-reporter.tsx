"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { reportSessionOutcome } from "./actions";
import { NOTE_REMOVED_MESSAGE } from "@/lib/moderation-message";
import { maybeConsentRedirect } from "@/lib/consent-redirect";

// "How did this go?" prompt for a session whose time has passed.
export function OutcomeReporter({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [mode, setMode] = useState<"idle" | "other">("idle");
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function report(outcome: "happened" | "no_show" | "other") {
    setStatus("working");
    setMsg(null);
    setNotice(null);
    const res = await reportSessionOutcome(sessionId, outcome, note.trim());
    if (maybeConsentRedirect(res.reason)) return;
    if (res.ok) {
      // router.refresh() keeps this client component mounted, so the soft notice
      // survives the server re-render.
      if (res.noteRemoved) setNotice(NOTE_REMOVED_MESSAGE);
      router.refresh();
    } else {
      setStatus("error");
      setMsg(res.message ?? "Couldn't save that — please try again.");
    }
  }

  return (
    <Card>
      <p className="text-sm font-medium text-foreground">How did this go?</p>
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
            className="w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-ring"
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
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="primary" size="sm" onClick={() => report("happened")} disabled={status === "working"}>
            It happened
          </Button>
          <Button variant="secondary" size="sm" onClick={() => report("no_show")} disabled={status === "working"}>
            The other person didn&apos;t show
          </Button>
          <Button variant="subtle" size="sm" onClick={() => setMode("other")} disabled={status === "working"}>
            It didn&apos;t happen / other
          </Button>
        </div>
      )}

      {status === "error" && msg && <p className="mt-2 text-sm text-danger">{msg}</p>}
      {notice && <p className="mt-2 text-sm text-muted">{notice}</p>}
    </Card>
  );
}
