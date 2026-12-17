"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { confirmHandraise, declineHandraise } from "./actions";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { tryAction, actionMessage } from "@/lib/safe-action";
import { InlineMessage } from "@/components/ui/inline-message";
import { interviewTypeLabel } from "../request/interview-types";
import { friendlyTz } from "../request/timezone";
import { formatRange, sessionEndIso } from "../request/availability";
import { domainDisplay } from "@/lib/domains";
import { levelLabel } from "../request/levels";
import { BookedMoment } from "@/components/motion/booked-moment";

export type IncomingHandraise = {
  invitation_id: string;
  volunteer_name: string | null;
  volunteer_summary: string | null;
  topic: string | null;
  role_domain: string | null;
  level: string | null;
  interview_types: string[] | null;
  proposed_start: string | null;
  proposed_end: string | null;
  slot_status: string | null;
};

const REASONS: Record<string, string> = {
  slot_unavailable: "That proposed time is no longer available.",
  request_full: "This request just filled up.",
  slot_in_past: "That proposed time has already passed.",
  time_conflict: "That time overlaps another mock one of you has booked.",
  invitation_not_active: "This raised hand is no longer active.",
  not_owner: "This isn't your request.",
};

export function HandraisesList({ items, tz }: { items: IncomingHandraise[]; tz: string }) {
  return (
    <ul className="mt-3 space-y-4">
      {items.map((it) => (
        <li key={it.invitation_id} data-tour="mocks-invite">
          <HandraiseCard item={it} tz={tz} />
        </li>
      ))}
    </ul>
  );
}

function HandraiseCard({ item, tz }: { item: IncomingHandraise; tz: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<"idle" | "working" | "confirmed" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);

  const details = [
    domainDisplay(item.role_domain),
    levelLabel(item.level),
    (item.interview_types ?? []).map(interviewTypeLabel).join(", ") || null,
  ]
    .filter(Boolean)
    .join("  ·  ");

  async function onConfirm() {
    setStatus("working");
    setMsg(null);
    const res = await tryAction(() => confirmHandraise(item.invitation_id));
    if (res && maybeConsentRedirect(res.reason)) return;
    // Booked: say so here (the same card an accepted invitation shows). The
    // list is not refreshed yet, or this card would vanish with its message.
    if (res?.ok) setStatus("confirmed");
    else {
      setStatus("error");
      setMsg(actionMessage(res, REASONS, "Couldn't confirm. Please try again."));
      if (res) router.refresh();
    }
  }

  async function onDecline() {
    setStatus("working");
    setMsg(null);
    const res = await tryAction(() => declineHandraise(item.invitation_id));
    if (res && maybeConsentRedirect(res.reason)) return;
    if (res?.ok) router.refresh();
    else {
      setStatus("error");
      setMsg(actionMessage(res, REASONS, "Couldn't decline. Please try again."));
      if (res) router.refresh();
    }
  }

  if (status === "confirmed") {
    return (
      <Card className="border-success/30 bg-success-soft text-center">
        <BookedMoment />
        <h3 className="mt-3 font-display text-xl font-semibold text-foreground">Booked. Rep locked in.</h3>
        <p role="status" className="mt-1 text-sm text-muted">
          Your mock with {item.volunteer_name ?? "your partner"} is booked.
        </p>
        <div className="mt-4">
          <Link href="/mocks?tab=upcoming" className="text-sm font-medium text-primary hover:underline">
            View your upcoming mocks →
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <h3 className="text-base font-semibold text-foreground">
        {item.volunteer_name ?? "A peer"} wants to practice with you
      </h3>
      {item.topic && <p className="mt-1 text-sm font-medium text-foreground">{item.topic}</p>}
      {details && <p className="mt-0.5 text-sm text-muted">{details}</p>}
      {item.volunteer_summary && (
        <p className="mt-2 text-sm text-muted">{item.volunteer_summary}</p>
      )}

      <p className="mt-3 text-sm">
        <span className="text-xs font-medium text-subtle">Proposed ({friendlyTz(tz)}): </span>
        {/* The proposal is a 90-min session starting at proposed_start (proposed_end is the
            end of the whole availability window, not the session). */}
        {item.proposed_start ? formatRange(item.proposed_start, sessionEndIso(item.proposed_start), tz) : "—"}
      </p>

      {status === "error" && <InlineMessage className="mt-3">{msg}</InlineMessage>}

      <div className="mt-4 flex items-center gap-3">
        <Button variant="primary" size="sm" onClick={onConfirm} disabled={status === "working"}>
          {status === "working" ? "Working…" : "Confirm"}
        </Button>
        <Button variant="subtle" size="sm" onClick={onDecline} disabled={status === "working"}>
          Decline
        </Button>
      </div>
    </Card>
  );
}
