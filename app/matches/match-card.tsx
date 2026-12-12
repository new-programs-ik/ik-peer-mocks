"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { Tag } from "@/components/ui/tag";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { createInvitation, rescindInvitation } from "../invitations/actions";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { domainDisplay } from "@/lib/domains";
import { levelLabel } from "../request/levels";
import type { UiMatch } from "./types";

export function MatchesResults({
  matches,
  requestId,
  invited = {},
}: {
  matches: UiMatch[];
  requestId: string;
  // Who is already invited to this request (learner id -> invitation id), as
  // the server saw it when the list loaded.
  invited?: Record<string, string>;
}) {
  if (matches.length === 0) {
    return (
      <Card className="mt-5 text-center">
        <h3 className="font-display text-lg font-semibold text-foreground">No matches yet</h3>
        <p className="mt-2 text-sm text-muted">
          No eligible peers turned up for this request. Try broadening it — allow other
          countries, widen the level — or check back as more learners join.
        </p>
      </Card>
    );
  }

  return (
    <ul className="stagger mt-5 space-y-4">
      {matches.map((m, i) => (
        <li key={m.id} style={{ "--i": i } as React.CSSProperties}>
          <MatchCard
            rank={i + 1}
            match={m}
            requestId={requestId}
            initialInvitationId={invited[m.id] ?? null}
          />
        </li>
      ))}
    </ul>
  );
}

const INVITE_REASONS: Record<string, string> = {
  already_invited: "Already invited",
  previously_declined: "They declined this request and can't be re-invited for it",
  request_full: "This request is full",
  request_not_open: "This request is closed",
  not_owner: "You don't own this request",
  cannot_invite_self: "You can't invite yourself",
  invitee_not_found: "Person not found",
  not_available: "This person isn't available to invite right now",
  no_learner: "Sign in to invite",
};

// Subtle reliability pill (secondary to the confidence badge). "New" for no history.
const RELIABILITY_STYLE: Record<string, string> = {
  Excellent: "bg-conf-high-soft text-conf-high",
  Good: "bg-conf-med-soft text-conf-med",
  Mixed: "bg-conf-fair-soft text-conf-fair",
  Low: "bg-conf-low-soft text-conf-low",
  New: "bg-surface-muted text-subtle",
};

// LinkedIn link — shown only when a (non-anonymous) URL is present; omitted
// cleanly otherwise. Normalizes a bare URL to https.
function LinkedInLink({ url }: { url: string | null }) {
  if (!url || !url.trim()) return null;
  const href = /^https?:\/\//i.test(url) ? url : `https://${url}`;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 rounded-sm bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-muted transition-colors hover:text-foreground"
    >
      <svg viewBox="0 0 24 24" fill="currentColor" className="h-3 w-3" aria-hidden="true">
        <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.34V9h3.42v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28zM5.34 7.43a2.07 2.07 0 1 1 0-4.14 2.07 2.07 0 0 1 0 4.14zM7.12 20.45H3.56V9h3.56v11.45zM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.22.79 24 1.77 24h20.45c.98 0 1.78-.78 1.78-1.73V1.73C24 .77 23.2 0 22.22 0z" />
      </svg>
      LinkedIn
    </a>
  );
}

function ReliabilityBadge({ tier, completed }: { tier: string | null; completed: number | null }) {
  const label = tier ?? "New";
  const style = RELIABILITY_STYLE[label] ?? RELIABILITY_STYLE.New;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-[11px] font-semibold", style)}>
      {label}
      {completed && completed > 0 ? ` · ${completed} session${completed === 1 ? "" : "s"}` : ""}
    </span>
  );
}

function MatchCard({
  rank,
  match,
  requestId,
  initialInvitationId = null,
}: {
  rank: number;
  match: UiMatch;
  requestId: string;
  // The pending invitation the server already holds for this person, if any.
  initialInvitationId?: string | null;
}) {
  const secondary = [domainDisplay(match.domain), levelLabel(match.seniority), match.country].filter(Boolean).join("  ·  ");
  // Starts as "invited" when an invitation is already waiting for this person's
  // reply, so a page reload doesn't bring the Invite button back.
  const [state, setState] = useState<"idle" | "inviting" | "invited" | "withdrawing" | "error">(
    initialInvitationId ? "invited" : "idle",
  );
  const [invitationId, setInvitationId] = useState<string | null>(initialInvitationId);
  const [msg, setMsg] = useState<string | null>(null);

  async function onInvite() {
    setState("inviting");
    setMsg(null);
    const res = await createInvitation(requestId, match.id);
    if (maybeConsentRedirect(res.reason)) return;
    if (res.ok) {
      setInvitationId(res.invitationId ?? null);
      setState("invited");
    } else {
      setState("error");
      setMsg(INVITE_REASONS[res.reason ?? ""] ?? res.message ?? "Couldn't send invite");
    }
  }

  async function onWithdraw() {
    if (!invitationId) return;
    const ok = window.confirm(
      "Withdraw this invitation?\n\nWithdrawing within 24 hours of your proposed times counts against your reliability.",
    );
    if (!ok) return;
    setState("withdrawing");
    setMsg(null);
    const res = await rescindInvitation(invitationId);
    if (maybeConsentRedirect(res.reason)) return;
    if (res.ok) {
      setInvitationId(null);
      setState("idle");
      setMsg("Invitation withdrawn.");
    } else {
      setState("error");
      setMsg(res.message ?? "Couldn't withdraw");
    }
  }

  return (
    <Card interactive>
      <div className="flex items-start gap-4">
        <span className="num hidden w-9 shrink-0 pt-1 text-2xl font-semibold text-subtle sm:block" aria-label={`Rank ${rank}`}>
          {String(rank).padStart(2, "0")}
        </span>
        <Avatar name={match.name} size="lg" />

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="truncate font-display text-lg font-semibold text-foreground">
                {match.name ?? "Peer"}
              </h3>
              {secondary && <p className="mt-0.5 text-sm text-muted">{secondary}</p>}
            </div>
            <div className="shrink-0 text-right leading-none">
              <span className="num block text-4xl font-semibold text-primary">{match.finalScore}</span>
              <span className="mt-1.5 block">
                <Badge level={match.confidence} />
              </span>
            </div>
          </div>

          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {match.pilotPartner && (
              <span
                className="inline-flex items-center rounded-sm bg-primary px-2 py-0.5 text-[11px] font-semibold text-on-primary"
                title="Picked by IK as a trusted practice partner for this pilot"
              >
                IK pilot partner
              </span>
            )}
            {match.sameCohort && (
              <span className="inline-flex items-center rounded-sm bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary">
                Your cohort
              </span>
            )}
            {match.joined === false && (
              <span
                className="inline-flex items-center rounded-sm bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-subtle"
                title="They haven't signed in to IK Peer Mocks yet — they'll get an email invite and may not reply"
              >
                Hasn&apos;t joined yet
              </span>
            )}
            <ReliabilityBadge tier={match.reliabilityTier} completed={match.reliabilityCompleted} />
            <LinkedInLink url={match.linkedinUrl} />
          </div>

          {match.rationale && (
            <p className="mt-3 text-sm leading-relaxed text-foreground">{match.rationale}</p>
          )}

          {match.reasons.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {match.reasons.map((r, i) => (
                <Tag key={i}>{r}</Tag>
              ))}
            </div>
          )}

          <div className="mt-4 flex items-center justify-end gap-3">
            {msg && (
              <span className={state === "error" ? "text-xs text-danger" : "text-xs text-muted"}>
                {msg}
              </span>
            )}
            {state === "invited" ? (
              <>
                <span className="text-xs font-medium text-conf-high">Invited ✓</span>
                <Button variant="subtle" size="sm" onClick={onWithdraw}>
                  Withdraw
                </Button>
              </>
            ) : state === "withdrawing" ? (
              <Button variant="subtle" size="sm" disabled>
                Withdrawing…
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={onInvite} disabled={state === "inviting"}>
                {state === "inviting" ? "Inviting…" : "Invite"}
              </Button>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
