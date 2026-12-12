"use client";

import { useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { recordConsent, dismissLaunchNotice } from "../settings/actions";
import { tryAction, actionMessage } from "@/lib/safe-action";
import { InlineMessage } from "@/components/ui/inline-message";
import { DeleteAccount } from "../settings/delete-account";

export function ConsentChoices({
  launchNoticeSeen,
  next,
}: {
  launchNoticeSeen: boolean;
  // Same-site path to return to after choosing (already checked by the page).
  next: string;
}) {
  const [showNotice, setShowNotice] = useState(!launchNoticeSeen);
  const [accepted, setAccepted] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);

  function dismissNotice() {
    setShowNotice(false);
    void dismissLaunchNotice();
  }

  async function choose(mode: "named" | "anonymous") {
    setStatus("working");
    setMsg(null);
    const res = await tryAction(() => recordConsent(mode));
    if (res?.ok) window.location.href = next;
    else {
      setStatus("error");
      setMsg(actionMessage(res, {}, "Couldn't save your choice. Please try again."));
    }
  }

  return (
    <div>
      {showNotice && (
        <Card className="mb-6 border-primary/30 bg-primary/5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                We&apos;ve launched IK Peer Mocks 🎉
              </h2>
              <p className="mt-1 text-sm text-muted">
                Practice interviews with your peers. Before you start, please choose how you&apos;d
                like to take part.
              </p>
            </div>
            <button
              type="button"
              onClick={dismissNotice}
              className="shrink-0 text-sm text-subtle hover:text-foreground"
              aria-label="Dismiss"
            >
              ✕
            </button>
          </div>
        </Card>
      )}

      <h1 className="font-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
        How would you like to take part?
      </h1>
      <p className="mt-2 text-sm text-muted">
        To match you with peers, your professional profile is shown to other learners. Please review
        our{" "}
        <Link
          href="/code-of-conduct"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-primary hover:underline"
        >
          Code of Conduct &amp; Terms
        </Link>{" "}
        (opens in a new tab){" "}
        and pick an option below. You can change this any time in Settings.
      </p>

      <div className="mt-6 space-y-4">
        {/* Option 1 — named */}
        <Card>
          <h3 className="text-base font-semibold text-foreground">Agree &amp; participate</h3>
          <p className="mt-1 text-sm text-muted">
            Normal use. Your real name is shown to potential partners, and you agree to the Code of
            Conduct.
          </p>
          <Button
            className="mt-3"
            variant="primary"
            size="sm"
            onClick={() => choose("named")}
            disabled={status === "working"}
          >
            Agree &amp; participate
          </Button>
        </Card>

        {/* Option 2 — anonymous */}
        <Card>
          <h3 className="text-base font-semibold text-foreground">Participate anonymously</h3>
          <p className="mt-1 text-sm text-muted">
            You stay matchable and can do mocks, but while people are browsing you show as a generic
            label (“IK Learner”) with your name hidden. Once a session is booked, your real name and
            email are shared with that one partner (and the calendar invite shows real names).
          </p>
          <label className="mt-3 flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
              className="h-4 w-4"
            />
            I accept the{" "}
            <Link
              href="/code-of-conduct"
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-primary hover:underline"
            >
              Code of Conduct
            </Link>
          </label>
          <Button
            className="mt-3"
            variant="secondary"
            size="sm"
            onClick={() => choose("anonymous")}
            disabled={!accepted || status === "working"}
          >
            Participate anonymously
          </Button>
        </Card>

        {/* Option 3 — leave */}
        <Card>
          <h3 className="text-base font-semibold text-foreground">I don&apos;t want to participate</h3>
          <p className="mt-1 text-sm text-muted">
            You won&apos;t be matched with anyone. You can remove your data now.
          </p>
          {leaving ? (
            <div className="mt-3">
              <DeleteAccount />
            </div>
          ) : (
            <Button className="mt-3" variant="subtle" size="sm" onClick={() => setLeaving(true)}>
              See removal options
            </Button>
          )}
        </Card>
      </div>

      {status === "error" && <InlineMessage className="mt-4">{msg}</InlineMessage>}
    </div>
  );
}
