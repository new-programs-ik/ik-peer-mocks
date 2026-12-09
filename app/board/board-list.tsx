"use client";

import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/ui/tag";
import { Avatar } from "@/components/ui/avatar";
import { raiseHand } from "./actions";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { interviewTypeLabel } from "../request/interview-types";
import { friendlyTz } from "../request/timezone";
import { formatRange, sessionEndIso } from "../request/availability";
import { StartPicker } from "../request/start-picker";
import { domainDisplay } from "@/lib/domains";
import { levelLabel } from "../request/levels";

export type BoardSlot = { id: string; start_time: string; end_time: string };
export type BoardRequest = {
  request_id: string;
  topic: string | null;
  role_domain: string | null;
  level: string | null;
  interview_types: string[] | null;
  description: string | null;
  requester_name: string | null;
  already_pending: boolean;
  previously_declined: boolean;
  slots: BoardSlot[];
};
export type BusyInterval = { start: string; end: string };

const REASONS: Record<string, string> = {
  already_pending: "You already have a pending request here.",
  request_full: "This request just filled up.",
  previously_declined: "You declined this request, so you can't raise a hand again.",
  slot_unavailable: "That time was just taken — pick another.",
  slot_in_past: "That time has already passed.",
  cross_country: "This request isn't open to other countries.",
  own_request: "This is your own request.",
  request_not_open: "This request is no longer open.",
};

export function BoardList({
  requests,
  tz,
  busy,
}: {
  requests: BoardRequest[];
  tz: string;
  busy: BusyInterval[];
}) {
  return (
    <ul className="mt-6 space-y-5">
      {requests.map((r) => (
        <li key={r.request_id}>
          <BoardCard request={r} tz={tz} busy={busy} />
        </li>
      ))}
    </ul>
  );
}

function overlapsInterval(startIso: string, endIso: string, busy: BusyInterval[]): boolean {
  const s = new Date(startIso).getTime();
  const e = new Date(endIso).getTime();
  return busy.some((b) => s < new Date(b.end).getTime() && e > new Date(b.start).getTime());
}

function BoardCard({ request, tz, busy }: { request: BoardRequest; tz: string; busy: BusyInterval[] }) {
  const details = [domainDisplay(request.role_domain), levelLabel(request.level)].filter(Boolean).join("  ·  ");
  const [selected, setSelected] = useState("");
  const [selectedStart, setSelectedStart] = useState("");
  const [state, setState] = useState<"idle" | "raising" | "raised" | "error">(
    request.already_pending ? "raised" : "idle",
  );
  const [msg, setMsg] = useState<string | null>(null);

  const blocked = request.previously_declined;
  const selectedSlot = request.slots.find((s) => s.id === selected);
  const conflictWarning =
    selectedStart && overlapsInterval(selectedStart, sessionEndIso(selectedStart), busy);

  async function onRaise() {
    if (!selected || !selectedStart) return;
    setState("raising");
    setMsg(null);
    const res = await raiseHand(request.request_id, selected, selectedStart);
    if (maybeConsentRedirect(res.reason)) return;
    if (res.ok) {
      setState("raised");
    } else {
      setState("error");
      setMsg(REASONS[res.reason ?? ""] ?? res.message ?? "Couldn't raise a hand.");
    }
  }

  return (
    <Card>
      <div className="flex items-start gap-4">
        <Avatar name={request.requester_name} size="lg" />
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-foreground">
            {request.topic ?? "(untitled request)"}
          </h3>
          <p className="mt-0.5 text-sm text-muted">
            {request.requester_name ?? "A peer"}
            {details ? `  ·  ${details}` : ""}
          </p>

          {request.description && (
            <p className="mt-3 whitespace-pre-wrap text-sm text-foreground">{request.description}</p>
          )}

          {request.interview_types && request.interview_types.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {request.interview_types.map((t) => (
                <Tag key={t}>{interviewTypeLabel(t)}</Tag>
              ))}
            </div>
          )}

          {blocked ? (
            <p className="mt-4 text-sm text-muted">You declined this request.</p>
          ) : state === "raised" ? (
            <p className="mt-4 text-sm font-medium text-conf-high">
              Hand raised — waiting for {request.requester_name ?? "the requester"} to confirm.
            </p>
          ) : (
            <>
              <div className="mt-4">
                <p className="text-xs font-medium text-subtle">
                  Propose a time ({friendlyTz(tz)})
                </p>
                <div className="mt-2 space-y-2">
                  {request.slots.map((s) => (
                    <label
                      key={s.id}
                      className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-surface-muted"
                    >
                      <input
                        type="radio"
                        name={`board-${request.request_id}`}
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
              </div>

              {selectedSlot && (
                <div className="mt-3">
                  <p className="text-xs font-medium text-subtle">Pick a 90-minute start</p>
                  <StartPicker
                    windowStartIso={selectedSlot.start_time}
                    windowEndIso={selectedSlot.end_time}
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

              {conflictWarning && (
                <p className="mt-2 text-xs text-warning">
                  Heads up: this overlaps a session you already have. You can still raise a hand,
                  but it can&apos;t be booked if it conflicts.
                </p>
              )}
              {state === "error" && msg && <p className="mt-2 text-sm text-danger">{msg}</p>}

              <div className="mt-4">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={onRaise}
                  disabled={state === "raising" || !selectedStart}
                >
                  {state === "raising" ? "Raising…" : "Raise hand"}
                </Button>
              </div>
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
