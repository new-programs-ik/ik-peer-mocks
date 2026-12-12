"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { createClient } from "@/utils/supabase/client";
import { deleteAccountAnonymize, eraseAccountFull } from "./actions";
import { tryAction, actionMessage } from "@/lib/safe-action";
import { InlineMessage } from "@/components/ui/inline-message";
import { RequiredMark } from "@/components/ui/field";

type Choice = "anonymize" | "erase";

const CONFIRM_WORD = "DELETE";

// The two account-exit options, with honest explanations + DOUBLE confirmation:
// pick an option (explains what happens), then type DELETE to execute. Used on
// /settings (Danger zone) and the consent screen's "I don't want to participate".
export function DeleteAccount() {
  const [chosen, setChosen] = useState<Choice | null>(null);
  const [typed, setTyped] = useState("");
  const [status, setStatus] = useState<"idle" | "working" | "done" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);

  function pick(choice: Choice) {
    setChosen(choice);
    setTyped("");
    setMsg(null);
  }

  async function run(choice: Choice) {
    setStatus("working");
    setMsg(null);
    const res = await tryAction(() => (choice === "anonymize" ? deleteAccountAnonymize() : eraseAccountFull()));
    if (res?.ok) {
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
      setMsg(actionMessage(res, {}, "Couldn't complete that. Please try again."));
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
        <div className="rounded-md border border-border p-3">
          <p className="text-sm font-medium text-foreground">Anonymize &amp; leave</p>
          <p className="mt-1 text-xs text-muted">
            Erases your name, email, and profile text and removes you from matching. A blank
            “Former member” placeholder stays so your past partners&apos; records remain intact.
          </p>
          {chosen === "anonymize" ? (
            <ConfirmStep
              typed={typed}
              setTyped={setTyped}
              onConfirm={() => run("anonymize")}
              onCancel={() => setChosen(null)}
              working={status === "working"}
              cta="Anonymize & leave"
            />
          ) : (
            <Button className="mt-3" variant="secondary" size="sm" onClick={() => pick("anonymize")}>
              Choose this
            </Button>
          )}
        </div>

        <div className="rounded-md border border-border p-3">
          <p className="text-sm font-medium text-foreground">Full erase</p>
          <p className="mt-1 text-xs text-muted">
            Everything above, plus deletes your personal profile and reliability data and scrubs
            your requests. Where data is shared with a partner (a session you both attended), your
            side is anonymized rather than deleted so their record isn&apos;t destroyed.
          </p>
          {chosen === "erase" ? (
            <ConfirmStep
              typed={typed}
              setTyped={setTyped}
              onConfirm={() => run("erase")}
              onCancel={() => setChosen(null)}
              working={status === "working"}
              cta="Fully erase"
            />
          ) : (
            <Button className="mt-3" variant="secondary" size="sm" onClick={() => pick("erase")}>
              Choose this
            </Button>
          )}
        </div>
      </div>

      {status === "error" && <InlineMessage className="mt-3">{msg}</InlineMessage>}
    </Card>
  );
}

// Second confirmation step: type DELETE to enable the final, irreversible action.
function ConfirmStep({
  typed,
  setTyped,
  onConfirm,
  onCancel,
  working,
  cta,
}: {
  typed: string;
  setTyped: (v: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
  working: boolean;
  cta: string;
}) {
  const ready = typed.trim().toUpperCase() === CONFIRM_WORD;
  return (
    <div className="mt-3">
      <label htmlFor="delete-confirm" className="text-xs font-medium text-muted">
        Type <span className="font-semibold text-danger">{CONFIRM_WORD}</span> to confirm
        <RequiredMark />
      </label>
      <input
        id="delete-confirm"
        type="text"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        autoComplete="off"
        aria-required
        className="mt-1 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-primary/30"
      />
      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={onConfirm}
          disabled={!ready || working}
          className="inline-flex h-9 items-center justify-center rounded-md bg-danger px-3 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-50 disabled:pointer-events-none"
        >
          {working ? "Working…" : cta}
        </button>
        <Button variant="subtle" size="sm" onClick={onCancel} disabled={working}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
