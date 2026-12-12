"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { recordConsent } from "./actions";
import { tryAction, actionMessage } from "@/lib/safe-action";
import { InlineMessage } from "@/components/ui/inline-message";

const MODE_LABEL: Record<string, string> = {
  named: "Participating (name shown)",
  anonymous: "Participating (anonymous)",
  none: "Not participating",
};

export function PrivacyControls({ currentMode }: { currentMode: string }) {
  const router = useRouter();
  const [accepted, setAccepted] = useState(false);
  const [status, setStatus] = useState<"idle" | "working" | "saved" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);

  async function setMode(mode: "named" | "anonymous") {
    setStatus("working");
    setMsg(null);
    const res = await tryAction(() => recordConsent(mode));
    if (res?.ok) {
      // Unlock the controls again and say it worked; the page data refreshes
      // underneath. (They used to stay greyed out until a reload.)
      setStatus("saved");
      setAccepted(false);
      router.refresh();
    } else {
      setStatus("error");
      setMsg(actionMessage(res, {}, "Couldn't update your choice. Please try again."));
    }
  }

  const participating = currentMode === "named" || currentMode === "anonymous";

  return (
    <Card>
      <h3 className="text-base font-semibold text-foreground">How you participate</h3>
      <p className="mt-1 text-sm text-muted">
        Current: <span className="font-medium text-foreground">{MODE_LABEL[currentMode] ?? currentMode}</span>
      </p>
      <p className="mt-2 text-sm text-muted">
        See the{" "}
        <Link href="/code-of-conduct" className="font-medium text-primary hover:underline">
          Code of Conduct
        </Link>
        . Anonymous means your name is hidden while peers browse; it&apos;s revealed to a partner
        once a session is booked.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {currentMode !== "named" && (
          <Button variant="primary" size="sm" onClick={() => setMode("named")} disabled={status === "working"}>
            {participating ? "Show my name" : "Participate with my name"}
          </Button>
        )}
        {currentMode !== "anonymous" && (
          <div className="flex flex-col gap-2">
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
                className="h-4 w-4"
              />
              I accept the Code of Conduct
            </label>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setMode("anonymous")}
              disabled={!accepted || status === "working"}
            >
              Participate anonymously
            </Button>
          </div>
        )}
      </div>

      {status === "error" && <InlineMessage className="mt-3">{msg}</InlineMessage>}
      {status === "saved" && (
        <InlineMessage tone="success" className="mt-3">
          Saved.
        </InlineMessage>
      )}
    </Card>
  );
}
