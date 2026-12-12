"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { reconfirmSession, declineReconfirmation } from "./actions";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { tryAction, actionMessage } from "@/lib/safe-action";
import { InlineMessage } from "@/components/ui/inline-message";
import { ConfirmInline } from "@/components/ui/confirm-inline";
import { friendlyTz } from "../request/timezone";
import { formatRange } from "../request/availability";
import { SessionTimePicker } from "../request/session-time-picker";

export type ReconfirmItem = {
  session_id: string;
  topic: string | null;
  other_name: string | null;
  original_start: string;
  original_end: string;
  slots: { id: string; start_time: string; end_time: string }[];
};

const REASONS: Record<string, string> = {
  slot_unavailable: "That time was just taken — here are the remaining options.",
  request_full: "This request just filled up.",
  slot_in_past: "That time has already passed.",
  time_conflict: "That time is no longer available.",
  not_reconfirmable: "This mock no longer needs reconfirming.",
  not_your_session: "This isn't your mock.",
};

export function ReconfirmList({ items, tz }: { items: ReconfirmItem[]; tz: string }) {
  return (
    <ul className="mt-3 space-y-4">
      {items.map((it) => (
        <li key={it.session_id}>
          <ReconfirmCard item={it} tz={tz} />
        </li>
      ))}
    </ul>
  );
}

function ReconfirmCard({ item, tz }: { item: ReconfirmItem; tz: string }) {
  const router = useRouter();
  const [selected, setSelected] = useState("");
  const [selectedStart, setSelectedStart] = useState("");
  const [status, setStatus] = useState<"idle" | "working" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  // Declining cancels the mock for good, so it is asked for twice (in the page).
  const [confirmingDecline, setConfirmingDecline] = useState(false);

  async function onReconfirm() {
    if (!selected || !selectedStart) return;
    setStatus("working");
    setMsg(null);
    const res = await tryAction(() => reconfirmSession(item.session_id, selected, selectedStart));
    if (res && maybeConsentRedirect(res.reason)) return;
    if (res?.ok) {
      router.refresh();
    } else {
      setStatus("error");
      setMsg(actionMessage(res, REASONS, "Couldn't reconfirm. Please try again."));
      // The server answered with a reason: the times on offer may have changed.
      // (With no answer at all, keep their choice so they can simply retry.)
      if (res) {
        setSelected("");
        setSelectedStart("");
        router.refresh();
      }
    }
  }

  async function onDecline() {
    setStatus("working");
    setMsg(null);
    const res = await tryAction(() => declineReconfirmation(item.session_id));
    if (res && maybeConsentRedirect(res.reason)) return;
    if (res?.ok) router.refresh();
    else {
      setStatus("error");
      setMsg(actionMessage(res, REASONS, "Couldn't decline. Please try again."));
      if (res) router.refresh();
    }
  }

  return (
    <Card className="border-conf-fair-soft">
      <h3 className="text-base font-semibold text-foreground">
        Reconfirm with {item.other_name ?? "your partner"}
      </h3>
      {item.topic && <p className="mt-1 text-sm font-medium text-foreground">{item.topic}</p>}
      <p className="mt-1 text-xs text-subtle">
        Was: {formatRange(item.original_start, item.original_end, tz)}. The times on the request
        have changed since.
      </p>

      <div className="mt-4">
        <p className="text-xs font-medium text-subtle">
          Pick a new time ({friendlyTz(tz)}): tap when you want to start
        </p>
        {item.slots.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No open times remain. You can decline.</p>
        ) : (
          <div className="mt-2">
            <SessionTimePicker
              slots={item.slots}
              tz={tz}
              slotId={selected}
              start={selectedStart}
              onPick={(id, iso) => {
                setSelected(id);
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
            title="Decline and cancel this mock?"
            body={`Your mock with ${item.other_name ?? "your partner"} will be cancelled. This can't be undone. It doesn't count against your reliability.`}
            confirmLabel="Decline and cancel"
            busyLabel="Cancelling…"
            cancelLabel="Go back"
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
          <Button variant="primary" size="sm" onClick={onReconfirm} disabled={status === "working" || !selectedStart}>
            {status === "working" ? "Working…" : "Reconfirm"}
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
