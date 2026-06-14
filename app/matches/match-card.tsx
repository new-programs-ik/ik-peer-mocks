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
import type { UiMatch } from "./types";

export function MatchesResults({
  matches,
  requestId,
}: {
  matches: UiMatch[];
  requestId: string;
}) {
  if (matches.length === 0) {
    return (
      <Card className="mt-5 text-center">
        <h3 className="text-base font-semibold text-foreground">No matches yet</h3>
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
          <MatchCard rank={i + 1} match={m} requestId={requestId} />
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

function ReliabilityBadge({ tier, completed }: { tier: string | null; completed: number | null }) {
  const label = tier ?? "New";
  const style = RELIABILITY_STYLE[label] ?? RELIABILITY_STYLE.New;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium", style)}>
      {label}
      {completed && completed > 0 ? ` · ${completed} session${completed === 1 ? "" : "s"}` : ""}
    </span>
  );
}

function MatchCard({
  rank,
  match,
  requestId,
}: {
  rank: number;
  match: UiMatch;
  requestId: string;
}) {
  const secondary = [match.domain, match.seniority, match.country].filter(Boolean).join("  ·  ");
  const [state, setState] = useState<"idle" | "inviting" | "invited" | "withdrawing" | "error">(
    "idle",
  );
  const [invitationId, setInvitationId] = useState<string | null>(null);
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
      "Withdraw this invitation?\n\nWithdrawing within 24 hours of your proposed times may affect your reliability (once reliability scoring is live).",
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
        <div className="relative">
          <Avatar name={match.name} size="lg" />
          <span className="absolute -left-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-border bg-surface text-[11px] font-semibold text-subtle">
            {rank}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h3 className="truncate text-base font-semibold text-foreground">
              {match.name ?? "Peer"}
            </h3>
            <div className="flex items-center gap-1.5">
              <Badge level={match.confidence} />
              <span className="text-xs font-medium text-subtle">· {match.finalScore}</span>
            </div>
          </div>
          {secondary && <p className="mt-0.5 text-sm text-muted">{secondary}</p>}

          <div className="mt-1.5">
            <ReliabilityBadge tier={match.reliabilityTier} completed={match.reliabilityCompleted} />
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
