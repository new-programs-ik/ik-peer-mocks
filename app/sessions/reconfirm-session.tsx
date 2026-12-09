"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { reconfirmSession, declineReconfirmation } from "./actions";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { friendlyTz } from "../request/timezone";
import { formatRange, sessionEndIso } from "../request/availability";
import { StartPicker } from "../request/start-picker";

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
  not_reconfirmable: "This session no longer needs reconfirming.",
  not_your_session: "This isn't your session.",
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
  const selectedWindow = item.slots.find((s) => s.id === selected);

  async function onReconfirm() {
    if (!selected || !selectedStart) return;
    setStatus("working");
    setMsg(null);
    const res = await reconfirmSession(item.session_id, selected, selectedStart);
    if (maybeConsentRedirect(res.reason)) return;
    if (res.ok) {
      router.refresh();
    } else {
      setStatus("error");
      setMsg(REASONS[res.reason ?? ""] ?? res.message ?? "Couldn't reconfirm.");
      setSelected("");
      router.refresh();
    }
  }

  async function onDecline() {
    setStatus("working");
    setMsg(null);
    const res = await declineReconfirmation(item.session_id);
    if (maybeConsentRedirect(res.reason)) return;
    if (res.ok) router.refresh();
    else {
      setStatus("error");
      setMsg(res.message ?? "Couldn't decline.");
      router.refresh();
    }
  }

  return (
    <Card className="border-conf-fair-soft">
      <h3 className="text-base font-semibold text-foreground">
        Reconfirm with {item.other_name ?? "your peer"}
      </h3>
      {item.topic && <p className="mt-1 text-sm font-medium text-foreground">{item.topic}</p>}
      <p className="mt-1 text-xs text-subtle">
        Was: {formatRange(item.original_start, item.original_end, tz)} — the requester changed the
        times.
      </p>

      <div className="mt-4">
        <p className="text-xs font-medium text-subtle">Pick a new time ({friendlyTz(tz)})</p>
        {item.slots.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No open times remain. You can decline.</p>
        ) : (
          <div className="mt-2 space-y-2">
            {item.slots.map((s) => (
              <label
                key={s.id}
                className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-surface-muted"
              >
                <input
                  type="radio"
                  name={`reconfirm-${item.session_id}`}
                  value={s.id}
                  checked={selected === s.id}
                  onChange={() => {
                    setSelected(s.id);
                    setSelectedStart("");
                  }}
                  className="h-4 w-4"
                />
                {formatRange(s.start_time, s.end_time, tz)}
              </label>
            ))}
          </div>
        )}
        {selectedWindow && (
          <div className="mt-3">
            <p className="text-xs font-medium text-subtle">Pick a 90-minute start</p>
            <StartPicker
              windowStartIso={selectedWindow.start_time}
              windowEndIso={selectedWindow.end_time}
              tz={tz}
              value={selectedStart}
              onChange={setSelectedStart}
            />
            {selectedStart && (
              <p className="mt-2 text-sm text-foreground">
                Session: {formatRange(selectedStart, sessionEndIso(selectedStart), tz)}
              </p>
            )}
          </div>
        )}
      </div>

      {status === "error" && msg && <p className="mt-3 text-sm text-danger">{msg}</p>}

      <div className="mt-4 flex items-center gap-3">
        <Button variant="primary" size="sm" onClick={onReconfirm} disabled={status === "working" || !selectedStart}>
          {status === "working" ? "Working…" : "Reconfirm"}
        </Button>
        <Button variant="subtle" size="sm" onClick={onDecline} disabled={status === "working"}>
          Decline
        </Button>
      </div>
    </Card>
  );
}
