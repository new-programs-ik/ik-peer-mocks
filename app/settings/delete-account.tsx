"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { createClient } from "@/utils/supabase/client";
import { deleteAccountAnonymize, eraseAccountFull } from "./actions";

type Choice = "anonymize" | "erase";

// The two account-exit options, with honest explanations + explicit confirm.
// Used on /settings and from the consent screen's "I don't want to participate".
export function DeleteAccount() {
  const [chosen, setChosen] = useState<Choice | null>(null);
  const [status, setStatus] = useState<"idle" | "working" | "done" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);

  async function run(choice: Choice) {
    setStatus("working");
    setMsg(null);
    const res = choice === "anonymize" ? await deleteAccountAnonymize() : await eraseAccountFull();
    if (res.ok) {
      setStatus("done");
      // Sign out and return to the landing page.
      try {
        const supabase = createClient();
        await supabase.auth.signOut();
      } catch {
        /* ignore — we redirect regardless */
      }
      window.location.href = "/";
    } else {
      setStatus("error");
      setMsg(res.message ?? "Couldn't complete that — please try again.");
    }
  }

  if (status === "done") {
    return (
      <Card>
        <p className="text-sm text-foreground">Your request has been processed. Signing you out…</p>
      </Card>
    );
  }

  return (
    <Card>
      <h3 className="text-base font-semibold text-foreground">Delete my account</h3>
      <p className="mt-1 text-sm text-muted">
        Any upcoming confirmed sessions will be cancelled and your partners notified. This is
        instant and can&apos;t be undone. Choose how much to remove:
      </p>

      <div className="mt-4 space-y-3">
        <div className="rounded-lg border border-border p-3">
          <p className="text-sm font-medium text-foreground">Anonymize &amp; leave</p>
          <p className="mt-1 text-xs text-muted">
            Erases your name, email, and profile text and removes you from matching. A blank
            “Former member” placeholder stays so your past partners&apos; records remain intact.
          </p>
          {chosen === "anonymize" ? (
            <div className="mt-3 flex items-center gap-3">
              <Button variant="primary" size="sm" onClick={() => run("anonymize")} disabled={status === "working"}>
                {status === "working" ? "Working…" : "Yes, anonymize & leave"}
              </Button>
              <Button variant="subtle" size="sm" onClick={() => setChosen(null)} disabled={status === "working"}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button className="mt-3" variant="secondary" size="sm" onClick={() => setChosen("anonymize")}>
              Choose this
            </Button>
          )}
        </div>

        <div className="rounded-lg border border-border p-3">
          <p className="text-sm font-medium text-foreground">Full erase</p>
          <p className="mt-1 text-xs text-muted">
            Everything above, plus deletes your personal profile and reliability data and scrubs
            your requests. Where data is shared with a partner (a session you both attended), your
            side is anonymized rather than deleted so their record isn&apos;t destroyed.
          </p>
          {chosen === "erase" ? (
            <div className="mt-3 flex items-center gap-3">
              <Button variant="primary" size="sm" onClick={() => run("erase")} disabled={status === "working"}>
                {status === "working" ? "Working…" : "Yes, fully erase"}
              </Button>
              <Button variant="subtle" size="sm" onClick={() => setChosen(null)} disabled={status === "working"}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button className="mt-3" variant="secondary" size="sm" onClick={() => setChosen("erase")}>
              Choose this
            </Button>
          )}
        </div>
      </div>

      {status === "error" && msg && <p className="mt-3 text-sm text-danger">{msg}</p>}
    </Card>
  );
}
