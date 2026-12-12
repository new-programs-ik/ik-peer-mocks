"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { confirmInvitation, declineInvitation } from "./actions";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { tryAction, actionMessage } from "@/lib/safe-action";
import { InlineMessage } from "@/components/ui/inline-message";
import { ConfirmInline } from "@/components/ui/confirm-inline";
import { interviewTypeLabel } from "../request/interview-types";
import { friendlyTz } from "../request/timezone";
import { domainDisplay } from "@/lib/domains";
import { levelLabel } from "../request/levels";
import { SessionTimePicker } from "../request/session-time-picker";
import type { PendingInvitation } from "./types";

// Honest, non-blaming messages for stale/lost-race outcomes. The list is also
// refreshed so the user sees the up-to-date state.
const CONFIRM_REASONS: Record<string, string> = {
  slot_unavailable: "That time was just taken — here are the remaining options.",
  request_full: "This request just filled up.",
  slot_in_past: "That time has already passed.",
  invitation_not_active: "This invitation is no longer active.",
  time_conflict: "That time is no longer available.",
  no_learner: "Please sign in again.",
  not_invitee: "This invitation isn't yours.",
};

export function InvitationsList({
  invitations,
  tz,
}: {
  invitations: PendingInvitation[];
  tz: string;
}) {
  return (
    <ul className="mt-6 space-y-5">
      {invitations.map((inv) => (
        <li key={inv.invitation_id}>
          <InvitationCard invitation={inv} tz={tz} />
        </li>
      ))}
    </ul>
  );
}

function InvitationCard({ invitation, tz }: { invitation: PendingInvitation; tz: string }) {
  const router = useRouter();
  const [selectedSlot, setSelectedSlot] = useState<string>("");
  const [selectedStart, setSelectedStart] = useState<string>("");
  const [status, setStatus] = useState<"idle" | "working" | "confirmed" | "declined" | "error">(
    "idle",
  );
  const [msg, setMsg] = useState<string | null>(null);
  // Declining is final, so it is asked for twice (in the page).
  const [confirmingDecline, setConfirmingDecline] = useState(false);

  const details = [
    domainDisplay(invitation.role_domain),
    levelLabel(invitation.level),
    (invitation.interview_types ?? []).map(interviewTypeLabel).join(", ") || null,
  ]
    .filter(Boolean)
    .join("  ·  ");

  async function onConfirm() {
    if (!selectedSlot || !selectedStart) return;
    setStatus("working");
    setMsg(null);
    const res = await tryAction(() => confirmInvitation(invitation.invitation_id, selectedSlot, selectedStart));
    if (res && maybeConsentRedirect(res.reason)) return;
    if (res?.ok) {
      setStatus("confirmed");
    } else {
      setStatus("error");
      setMsg(actionMessage(res, CONFIRM_REASONS, "Couldn't confirm. Please try again."));
      // The server answered with a reason: the times or places may have changed.
      // (With no answer at all, keep their choice so they can simply retry.)
      if (res) {
        setSelectedSlot("");
        setSelectedStart("");
        router.refresh();
      }
    }
  }

  async function onDecline() {
    setStatus("working");
    setMsg(null);
    const res = await tryAction(() => declineInvitation(invitation.invitation_id));
    if (res && maybeConsentRedirect(res.reason)) return;
    if (res?.ok) {
      setStatus("declined");
      router.refresh();
    } else {
      setStatus("error");
      setMsg(actionMessage(res, CONFIRM_REASONS, "Couldn't decline. Please try again."));
      if (res) router.refresh();
    }
  }

  if (status === "confirmed") {
    return (
      <Card className="border-success/30 bg-success-soft text-center">
        <span className="animate-pop mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success text-white">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6" aria-hidden="true">
            <path d="m5 12 4.5 4.5L19 7" />
          </svg>
        </span>
        <h3 className="mt-3 font-display text-xl font-semibold text-foreground">Booked. Rep locked in.</h3>
        <p className="mt-1 text-sm text-muted">
          Your session with {invitation.inviter_name ?? "your peer"} is scheduled.
        </p>
        <div className="mt-4">
          <Link href="/mocks?tab=upcoming" className="text-sm font-medium text-primary hover:underline">
            View your upcoming mocks →
          </Link>
        </div>
      </Card>
    );
  }

  if (status === "declined") {
    return (
      <Card>
        <p className="text-sm text-muted">Invitation declined.</p>
      </Card>
    );
  }

  return (
    <Card>
      <h3 className="text-base font-semibold text-foreground">
        {invitation.inviter_name ?? "A peer"} invited you to practice
      </h3>
      <p className="mt-1 text-sm font-medium text-foreground">
        {invitation.topic ?? "(untitled request)"}
      </p>
      {details && <p className="mt-0.5 text-sm text-muted">{details}</p>}
      {invitation.description && (
        <p className="mt-3 whitespace-pre-wrap text-sm text-foreground">{invitation.description}</p>
      )}

      <div className="mt-4">
        <p className="text-xs font-medium text-subtle">
          Choose a time ({friendlyTz(tz)}): tap when you want to start
        </p>
        {invitation.slots.length === 0 ? (
          <p className="mt-2 text-sm text-muted">
            No open times remain for this request. You can decline.
          </p>
        ) : (
          <div className="mt-2">
            <SessionTimePicker
              slots={invitation.slots}
              tz={tz}
              slotId={selectedSlot}
              start={selectedStart}
              onPick={(id, iso) => {
                setSelectedSlot(id);
                setSelectedStart(iso);
              }}
            />
          </div>
        )}
      </div>

      {status === "error" && !confirmingDecline && <InlineMessage className="mt-3">{msg}</InlineMessage>}

      {confirmingDecline ? (
        <div className="mt-4">
          <ConfirmInline
            title="Decline this invitation?"
            body={`This is final. ${invitation.inviter_name ?? "This peer"} can't invite you to this request again, and you can't raise a hand on it.`}
            confirmLabel="Decline"
            busyLabel="Declining…"
            busy={status === "working"}
            error={status === "error" ? msg : null}
            onConfirm={onDecline}
            onCancel={() => {
              setConfirmingDecline(false);
              setStatus("idle");
              setMsg(null);
            }}
          />
        </div>
      ) : (
        <div className="mt-4 flex items-center gap-3">
          <Button
            variant="primary"
            size="sm"
            onClick={onConfirm}
            disabled={status === "working" || !selectedStart}
          >
            {status === "working" ? "Working…" : "Confirm"}
          </Button>
          <Button
            variant="subtle"
            size="sm"
            onClick={() => {
              setStatus("idle");
              setMsg(null);
              setConfirmingDecline(true);
            }}
            disabled={status === "working"}
          >
            Decline
          </Button>
        </div>
      )}
    </Card>
  );
}
