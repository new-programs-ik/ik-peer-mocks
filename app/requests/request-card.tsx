import { Card } from "@/components/ui/card";
import { Tag } from "@/components/ui/tag";
import { interviewTypeLabel } from "../request/interview-types";
import { domainDisplay } from "@/lib/domains";
import { levelLabel } from "../request/levels";
import { AvailabilityChips } from "../request/availability-chips";
import { RequestActions } from "../request/request-actions";
import { SuggestionsPanel } from "./suggestions-panel";
import { DateBlock } from "@/components/ui/date-block";
import { CountUp } from "@/components/ui/count-up";
import type { RequestSignal } from "@/lib/request-signals";

export type RequestRow = {
  id: string;
  topic: string | null;
  description: string | null;
  role_domain: string | null;
  target_company: string | null;
  level: string | null;
  interview_types: string[] | null;
  cross_country_ok: boolean | null;
  max_sessions: number | null;
  status: string | null;
  created_at: string;
  expires_at: string | null;
};
export type SlotRow = { request_id: string; start_time: string; end_time: string; status: string };

function expiresDays(iso: string | null): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 0;
  return Math.ceil(ms / 86_400_000);
}

// Closed / past request as one compact row (date, topic, focus, outcome) —
// the full card is only for requests that are still open.
export function PastRequestRow({
  request: r,
  slots,
  tz,
}: {
  request: RequestRow;
  slots: SlotRow[];
  tz: string;
}) {
  const booked = slots.find((s) => s.status === "booked");
  const first = booked ?? slots.find((s) => s.status === "open") ?? slots[0];
  const expired = r.status === "open" && expiresDays(r.expires_at) === 0;
  const outcome = booked ? "Booked" : expired ? "Expired" : r.status === "closed" ? "Closed" : (r.status ?? "Closed");
  const focus = [domainDisplay(r.role_domain), levelLabel(r.level), ...(r.interview_types ?? []).map(interviewTypeLabel)]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="flex items-center gap-5 px-1 py-3">
      {first ? <DateBlock iso={first.start_time} tz={tz} muted /> : <span className="w-10 shrink-0" />}
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold text-foreground">{r.topic ?? "(untitled request)"}</p>
        {focus && <p className="truncate text-sm text-muted">{focus}</p>}
      </div>
      <span
        className={`shrink-0 rounded-sm px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
          booked ? "bg-primary-soft text-primary" : "bg-surface-muted text-subtle"
        }`}
      >
        {outcome}
      </span>
    </div>
  );
}

// Scoreboard mini-stat for the signal strip: 2px rule, big number, short label.
function MiniStat({
  value,
  label,
  highlight = false,
}: {
  value: React.ReactNode;
  label: string;
  highlight?: boolean;
}) {
  return (
    <div className="border-t-2 border-foreground pt-2">
      <span className={`num block text-3xl font-semibold ${highlight ? "text-primary" : "text-foreground"}`}>
        {value}
      </span>
      <span className="mt-1.5 block text-xs font-medium text-muted">{label}</span>
    </div>
  );
}

export function RequestCard({
  request: r,
  slots,
  signal,
  tz,
}: {
  request: RequestRow;
  slots: SlotRow[];
  signal: RequestSignal;
  tz: string;
}) {
  const isOpen = r.status === "open";
  const days = expiresDays(r.expires_at);
  const expired = isOpen && days === 0;
  // A window is 'open' (bookable), 'booked' (has a session) or 'closed' (replaced
  // by a time edit, or left over when the request filled). Show only live windows
  // (same rule as the edit page) and lock Delete only for a real booking.
  const liveSlots = slots.filter((s) => s.status === "open" || s.status === "booked");
  const anyBooked = slots.some((s) => s.status === "booked");
  const max = r.max_sessions ?? 1;
  const secondary = [domainDisplay(r.role_domain), levelLabel(r.level), r.target_company].filter(Boolean).join(" · ");

  return (
    <Card className="overflow-hidden">
      {/* Zone 1 — Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-display text-xl font-semibold tracking-tight text-foreground">
            {r.topic ?? "(untitled request)"}
          </h2>
          {secondary && <p className="mt-0.5 text-sm text-muted">{secondary}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
              isOpen && !expired ? "bg-primary-soft text-primary" : "bg-surface-muted text-subtle"
            }`}
          >
            {expired ? "Expired" : isOpen ? "Open" : "Closed"}
          </span>
          {isOpen && !expired && days !== null && (
            <span className="text-xs text-subtle">
              {days <= 1 ? "expires soon" : `expires in ${days}d`}
            </span>
          )}
        </div>
      </div>

      {r.interview_types && r.interview_types.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {r.interview_types.map((t) => (
            <Tag key={t}>{interviewTypeLabel(t)}</Tag>
          ))}
        </div>
      )}

      {r.description && (
        <p className="mt-3 line-clamp-2 whitespace-pre-wrap text-sm text-foreground">
          {r.description}
        </p>
      )}

      {/* Zone 2 — Details (availability, local time) */}
      <div className="mt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-subtle">Your free times</p>
        <AvailabilityChips windows={liveSlots} tz={tz} className="mt-2" />
      </div>

      {/* Zone 3 — Signal strip (live, scannable; zeros de-emphasized) */}
      {isOpen && (
        <div className="mt-5" data-tour="req-counts">
          <div className="grid grid-cols-3 gap-4 sm:gap-6">
            <MiniStat
              value={<CountUp value={signal.potential} />}
              label={signal.potential === 1 ? "potential match" : "potential matches"}
            />
            <MiniStat
              value={<CountUp value={signal.raisedHands} />}
              label="want to practice"
              highlight={signal.raisedHands > 0}
            />
            <MiniStat
              value={
                <>
                  <CountUp value={signal.filled} />
                  <span className="text-subtle">/{max}</span>
                </>
              }
              label="booked"
            />
          </div>
          {signal.pendingSent > 0 && (
            <p className="mt-2 text-xs text-subtle">{signal.pendingSent} invited, waiting for a reply</p>
          )}
        </div>
      )}

      {/* Zone 4 — Actions */}
      {isOpen ? (
        <div className="mt-5 border-t border-border pt-4">
          <SuggestionsPanel requestId={r.id} />
          <div className="mt-3">
            <RequestActions
              requestId={r.id}
              status={r.status ?? "open"}
              canDelete={!anyBooked && !signal.hasSessions}
            />
          </div>
        </div>
      ) : (
        <p className="mt-4 border-t border-border pt-4 text-xs text-subtle">
          This request is {r.status ?? "closed"}.
        </p>
      )}
    </Card>
  );
}

