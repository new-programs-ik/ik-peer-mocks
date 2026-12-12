"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { maybeConsentRedirect, SUSPENDED_MESSAGE } from "@/lib/consent-redirect";
import { tryAction, CONNECTION_MESSAGE } from "@/lib/safe-action";
import { InlineMessage } from "@/components/ui/inline-message";
import { INVITES_PER_DAY } from "@/lib/cohorts";
import { inviteClassmates, type InviteResult } from "./actions";

// "Your cohort: X · Invite classmates" — copy a personal join link or email
// invites (fixed text). Shown on Home and in Settings for cohort members.
export function InviteClassmates({ cohortName, inviteUrl }: { cohortName: string; inviteUrl: string | null }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [emails, setEmails] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<InviteResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  async function copy() {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // The browser refused. The link is on screen, so it can be copied by hand.
      setProblem("Couldn't copy it for you. Select the link above and copy it.");
    }
  }

  async function send() {
    setBusy(true);
    setResult(null);
    setProblem(null);
    const r = await tryAction(() => inviteClassmates(emails));
    setBusy(false);
    if (!r) {
      setProblem(CONNECTION_MESSAGE);
      return;
    }
    if (maybeConsentRedirect(r.reason)) return;
    if (r.reason === "account_suspended") {
      setProblem(SUSPENDED_MESSAGE);
      return;
    }
    setResult(r);
    if (r.ok) setEmails("");
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-sm text-muted">
          Your cohort: <span className="font-semibold text-foreground">{cohortName}</span>
        </p>
        {inviteUrl ? (
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            className="text-sm font-semibold text-primary hover:underline"
          >
            Invite classmates
          </button>
        ) : (
          <p className="text-xs text-subtle">Invites are paused (your cohort&apos;s join link is off).</p>
        )}
      </div>

      {open && inviteUrl && (
        <div className="mt-3 rounded-md border border-border bg-surface p-4">
          <p className="text-sm font-semibold text-foreground">Share your link</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-sm bg-surface-muted px-2 py-1.5 text-xs text-muted">
              {inviteUrl}
            </code>
            <Button variant="secondary" size="sm" onClick={copy}>
              {copied ? "Copied" : "Copy link"}
            </Button>
          </div>

          <label htmlFor="invite-emails" className="mt-4 block text-sm font-semibold text-foreground">
            Or email them an invite
          </label>
          <p className="text-xs text-subtle">
            Up to {INVITES_PER_DAY} a day. Separate addresses with commas or new lines.
          </p>
          <textarea
            id="invite-emails"
            rows={3}
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
            placeholder="name@example.com"
            className="mt-2 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-ring focus:ring-2 focus:ring-primary/30"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button variant="primary" size="sm" disabled={busy || !emails.trim()} onClick={send}>
              {busy ? "Sending…" : "Send invites"}
            </Button>
            {result && <InviteSummary r={result} />}
            <InlineMessage>{problem}</InlineMessage>
          </div>
        </div>
      )}
    </div>
  );
}

function InviteSummary({ r }: { r: InviteResult }) {
  const parts: string[] = [];
  if (!r.ok && r.message) parts.push(r.message);
  if (r.sent.length) parts.push(`Sent to ${r.sent.length} ${r.sent.length === 1 ? "person" : "people"}.`);
  if (r.invalid.length) parts.push(`Skipped (not valid): ${r.invalid.join(", ")}.`);
  if (r.overLimit.length) parts.push(`Not sent (daily limit): ${r.overLimit.join(", ")}.`);
  return (
    <p role={r.ok ? "status" : "alert"} className={r.ok ? "text-xs text-muted" : "text-xs text-danger"}>
      {parts.join(" ")}
    </p>
  );
}
