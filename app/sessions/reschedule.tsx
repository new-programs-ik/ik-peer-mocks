"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { proposeReschedule, confirmReschedule, rejectReschedule } from "./actions";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { tryAction, actionMessage } from "@/lib/safe-action";
import { InlineMessage } from "@/components/ui/inline-message";
import { SessionTimePicker } from "../request/session-time-picker";
import { friendlyTz } from "../request/timezone";
import { formatRange, sessionEndIso } from "../request/availability";

type Window = { id: string; start_time: string; end_time: string };

const REASONS: Record<string, string> = {
  slot_unavailable: "That window is no longer available.",
  slot_in_past: "That time has already passed.",
  invalid_start: "That start doesn't fit a 90-minute session.",
  time_conflict: "That time overlaps another scheduled session.",
  already_proposed: "A reschedule is already proposed.",
  must_be_other_party: "The other participant needs to confirm it.",
  no_proposal: "There's no active proposal.",
  not_reschedulable: "This session can't be rescheduled.",
};

export function ReschedulePanel({
  sessionId,
  viewerTz,
  rescheduleStatus,
  proposedStart,
  proposedByMe,
  otherName,
  windows,
  currentStart,
  bare = false,
}: {
  sessionId: string;
  viewerTz: string;
  rescheduleStatus: string | null;
  proposedStart: string | null;
  proposedByMe: boolean;
  otherName: string | null;
  windows: Window[];
  // The mock's present start, so the picker can grey that time out.
  currentStart: string;
  // Render without its own card (the session page groups it with Cancel).
  bare?: boolean;
}) {
  const router = useRouter();
  const tz = viewerTz || "UTC";
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState("");
  const [selectedStart, setSelectedStart] = useState("");
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);

  // `res` is null when the call never got an answer (see tryAction).
  function fail(res: { reason?: string } | null) {
    if (res && maybeConsentRedirect(res.reason)) return;
    setStatus("error");
    setMsg(actionMessage(res, REASONS, "That didn't go through. Please try again."));
    if (res) router.refresh();
  }

  async function onPropose() {
    if (!selected || !selectedStart) return;
    setStatus("working");
    setMsg(null);
    const res = await tryAction(() => proposeReschedule(sessionId, selected, selectedStart));
    if (res?.ok) router.refresh();
    else fail(res);
  }
  async function onConfirm() {
    setStatus("working");
    setMsg(null);
    const res = await tryAction(() => confirmReschedule(sessionId));
    if (res?.ok) router.refresh();
    else fail(res);
  }
  async function onReject() {
    setStatus("working");
    setMsg(null);
    const res = await tryAction(() => rejectReschedule(sessionId));
    if (res?.ok) router.refresh();
    else fail(res);
  }

  if (rescheduleStatus === "proposed" && proposedStart) {
    return (
      <Card className="border-conf-fair-soft">
        <p className="text-sm font-medium text-foreground">Reschedule proposed</p>
        <p className="mt-1 text-sm text-muted">
          New time: {formatRange(proposedStart, sessionEndIso(proposedStart), tz)}
        </p>
        {status === "error" && <InlineMessage className="mt-2">{msg}</InlineMessage>}
        {proposedByMe ? (
          <div className="mt-3 flex items-center gap-3">
            <span className="text-sm text-muted">
              Waiting for {otherName ?? "the other person"} to confirm.
            </span>
            <Button variant="subtle" size="sm" onClick={onReject} disabled={status === "working"}>
              Withdraw
            </Button>
          </div>
        ) : (
          <div className="mt-3 flex gap-3">
            <Button variant="primary" size="sm" onClick={onConfirm} disabled={status === "working"}>
              {status === "working" ? "Working…" : "Confirm new time"}
            </Button>
            <Button variant="subtle" size="sm" onClick={onReject} disabled={status === "working"}>
              Reject
            </Button>
          </div>
        )}
      </Card>
    );
  }

  const body = !open ? (
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
          Propose new time
        </Button>
      ) : (
        <>
          <p className="text-sm font-medium text-foreground">Propose a new time</p>
          <p className="mt-1 text-xs text-muted">
            The other person must confirm — the session stays at its current time until then.
            Proposing within 24 hours of the session counts against your reliability.
          </p>

          <div className="mt-3">
            <p className="text-xs font-medium text-subtle">
              Tap a new start time ({friendlyTz(tz)})
            </p>
            <div className="mt-2">
              <SessionTimePicker
                slots={windows}
                tz={tz}
                slotId={selected}
                start={selectedStart}
                onPick={(id, iso) => {
                  setSelected(id);
                  setSelectedStart(iso);
                }}
                summaryLabel="New session"
                currentStart={currentStart}
              />
            </div>
          </div>

          {status === "error" && <InlineMessage className="mt-2">{msg}</InlineMessage>}

          <div className="mt-4 flex items-center gap-3">
            <Button
              variant="primary"
              size="sm"
              onClick={onPropose}
              disabled={status === "working" || !selectedStart}
            >
              {status === "working" ? "Proposing…" : "Propose"}
            </Button>
            <Button variant="subtle" size="sm" onClick={() => setOpen(false)} disabled={status === "working"}>
              Cancel
            </Button>
          </div>
        </>
      );
  if (bare) return open ? <div className="w-full">{body}</div> : body;
  return <Card>{body}</Card>;
}
