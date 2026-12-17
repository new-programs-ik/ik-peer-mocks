"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tag } from "@/components/ui/tag";
import { Avatar } from "@/components/ui/avatar";
import { raiseHand } from "./actions";
import { rescindInvitation } from "../invitations/actions";
import { ConfirmInline } from "@/components/ui/confirm-inline";
import { withdrawIsLate, type Standing } from "@/lib/board-standing";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { tryAction, actionMessage } from "@/lib/safe-action";
import { InlineMessage } from "@/components/ui/inline-message";
import { interviewTypeLabel } from "../request/interview-types";
import { friendlyTz } from "../request/timezone";
import { formatRange, sessionEndIso } from "../request/availability";
import { SessionTimePicker } from "../request/session-time-picker";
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

const WITHDRAW_REASONS: Record<string, string> = {
  not_inviter: "This isn't your raised hand.",
  no_learner: "Please sign in again.",
};

// What the server says about me on this request. When it changes (after a
// refresh), the card starts again from it instead of keeping a stale view.
function standingKey(r: BoardRequest, s: Standing | undefined): string {
  return `${r.already_pending}:${s?.kind ?? ""}:${s?.kind === "raised" ? s.invitationId : ""}`;
}

export function BoardList({
  requests,
  tz,
  busy,
  standing = {},
}: {
  requests: BoardRequest[];
  tz: string;
  busy: BusyInterval[];
  // Where the viewer already stands on a request, keyed by request id.
  standing?: Record<string, Standing>;
}) {
  return (
    <ul className="mt-6 space-y-5">
      {requests.map((r) => (
        <li key={r.request_id}>
          <BoardCard
            key={standingKey(r, standing[r.request_id])}
            request={r}
            tz={tz}
            busy={busy}
            standing={standing[r.request_id]}
          />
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

function BoardCard({
  request,
  tz,
  busy,
  standing,
}: {
  request: BoardRequest;
  tz: string;
  busy: BusyInterval[];
  standing?: Standing;
}) {
  const router = useRouter();
  const details = [domainDisplay(request.role_domain), levelLabel(request.level)].filter(Boolean).join("  ·  ");
  const owner = request.requester_name ?? "the person who posted it";
  const [selected, setSelected] = useState("");
  const [selectedStart, setSelectedStart] = useState("");
  const [state, setState] = useState<"idle" | "raising" | "error">("idle");
  const [msg, setMsg] = useState<string | null>(null);
  // Where I stand on this request. "unknown" = the server says something of
  // mine is in progress here, but not what (its details could not be read).
  const [mine, setMine] = useState<Standing | "unknown" | null>(
    standing ?? (request.already_pending ? "unknown" : null),
  );
  // The in-page "Withdraw your raised hand?" step. `late` is worked out when
  // it opens: would withdrawing now count against reliability?
  const [withdraw, setWithdraw] = useState<{ late: boolean; working: boolean } | null>(null);
  const [withdrawProblem, setWithdrawProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const blocked = request.previously_declined;
  const conflictWarning =
    selectedStart && overlapsInterval(selectedStart, sessionEndIso(selectedStart), busy);

  async function onRaise() {
    if (!selected || !selectedStart) return;
    setState("raising");
    setMsg(null);
    setNotice(null);
    const res = await tryAction(() => raiseHand(request.request_id, selected, selectedStart));
    if (res && maybeConsentRedirect(res.reason)) return;
    if (res?.ok) {
      setState("idle");
      setMine(
        res.invitationId
          ? { kind: "raised", invitationId: res.invitationId, proposedStart: selectedStart }
          : "unknown",
      );
    } else {
      setState("error");
      setMsg(actionMessage(res, REASONS, "Couldn't raise a hand. Please try again."));
    }
  }

  // Runs after the in-page "Withdraw your raised hand?" step is confirmed.
  async function onWithdraw() {
    if (!mine || mine === "unknown" || mine.kind !== "raised" || !withdraw) return;
    setWithdraw({ ...withdraw, working: true });
    setWithdrawProblem(null);
    const res = await tryAction(() => rescindInvitation(mine.invitationId));
    if (res && maybeConsentRedirect(res.reason)) return;
    if (res?.ok) {
      setMine(null);
      setWithdraw(null);
      setSelected("");
      setSelectedStart("");
      setNotice(
        res.rescindedLate
          ? "Raised hand withdrawn. The start you proposed was less than 24 hours away, so it counts against your reliability."
          : "Raised hand withdrawn. You can pick another time below.",
      );
    } else if (res?.reason === "invitation_not_active") {
      // It was answered while this page was open (confirmed, declined, or the
      // times changed). Fetch the real state; the card restarts from it.
      setWithdraw({ ...withdraw, working: false });
      setWithdrawProblem("This raised hand has already been answered. Look in My Mocks.");
      router.refresh();
    } else {
      // Stay on the question so they can try again or keep the raised hand.
      setWithdraw({ ...withdraw, working: false });
      setWithdrawProblem(actionMessage(res, WITHDRAW_REASONS, "Couldn't withdraw it. Please try again."));
    }
  }

  return (
    // Marked for the page tour only while a hand can be raised on it, so the
    // card, its start times and its button are pointed at together.
    <Card data-tour={!blocked && !mine ? "browse-card" : undefined}>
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
          ) : mine === "unknown" ? (
            <p className="mt-4 text-sm text-muted">
              You already have something waiting on this request.{" "}
              <Link href="/mocks?tab=invitations" className="font-medium text-primary hover:underline">
                See My Mocks
              </Link>
            </p>
          ) : mine?.kind === "booked" ? (
            <p className="mt-4 text-sm font-medium text-conf-high">
              You have a mock booked on this request.{" "}
              <Link href="/mocks?tab=upcoming" className="text-primary hover:underline">
                See My Mocks
              </Link>
            </p>
          ) : mine?.kind === "reconfirm" ? (
            <p className="mt-4 text-sm font-medium text-conf-fair">
              Your mock on this request needs a new time.{" "}
              <Link href="/mocks?tab=upcoming" className="text-primary hover:underline">
                Reconfirm in My Mocks
              </Link>
            </p>
          ) : mine?.kind === "over" ? (
            <p className="mt-4 text-sm text-muted">
              You were booked on this request before, so you can&apos;t raise a hand on it again.
            </p>
          ) : mine?.kind === "invited" ? (
            <p className="mt-4 text-sm font-medium text-conf-high">
              {request.requester_name ?? "The person who posted it"} invited you to this request.{" "}
              <Link href="/mocks?tab=invitations" className="text-primary hover:underline">
                Answer in My Mocks
              </Link>
            </p>
          ) : mine?.kind === "raised" ? (
            <div className="mt-4">
              <p className="text-sm font-medium text-conf-high">
                Hand raised
                {mine.proposedStart
                  ? ` for ${formatRange(mine.proposedStart, sessionEndIso(mine.proposedStart), tz)}`
                  : ""}
                . Waiting for {owner} to confirm.
              </p>
              {withdraw ? (
                <div className="mt-3">
                  <ConfirmInline
                    title="Withdraw your raised hand?"
                    body={
                      withdraw.late
                        ? "The start you proposed is less than 24 hours away, so withdrawing now counts against your reliability."
                        : "You can raise a hand on this request again afterwards."
                    }
                    confirmLabel="Withdraw"
                    busyLabel="Withdrawing…"
                    busy={withdraw.working}
                    error={withdrawProblem}
                    onConfirm={onWithdraw}
                    onCancel={() => {
                      setWithdrawProblem(null);
                      setWithdraw(null);
                    }}
                  />
                </div>
              ) : (
                <div className="mt-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setWithdrawProblem(null);
                      setWithdraw({ late: withdrawIsLate(mine.proposedStart, Date.now()), working: false });
                    }}
                  >
                    Withdraw
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <>
              <InlineMessage tone="info" className="mt-4">
                {notice}
              </InlineMessage>
              <div className="mt-4" data-tour="browse-starts">
                <p className="text-xs font-medium text-subtle">
                  Propose a time ({friendlyTz(tz)}): tap when you want to start
                </p>
                <div className="mt-2">
                  <SessionTimePicker
                    slots={request.slots}
                    tz={tz}
                    slotId={selected}
                    start={selectedStart}
                    onPick={(id, iso) => {
                      setSelected(id);
                      setSelectedStart(iso);
                    }}
                  />
                </div>
              </div>

              {conflictWarning && (
                <p className="mt-2 text-xs text-warning">
                  Heads up: this overlaps a mock you already have booked. You can still raise a
                  hand, but it can&apos;t be booked if the two clash.
                </p>
              )}
              {state === "error" && <InlineMessage className="mt-2">{msg}</InlineMessage>}

              <div className="mt-4">
                <Button
                  data-tour="browse-raise"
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
