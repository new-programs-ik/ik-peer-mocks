import { Card } from "@/components/ui/card";
import { Tag } from "@/components/ui/tag";
import { interviewTypeLabel } from "../request/interview-types";
import { RequestActions } from "../request/request-actions";
import { SuggestionsPanel } from "./suggestions-panel";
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

function startLabel(iso: string, tz: string): string {
  return new Date(iso).toLocaleString("en-US", {
    timeZone: tz,
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}
function endLabel(iso: string, tz: string): string {
  return new Date(iso).toLocaleString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" });
}
function expiresDays(iso: string | null): number | null {
  if (!iso) return null;
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 0;
  return Math.ceil(ms / 86_400_000);
}

function SignalPill({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: "neutral" | "accent" | "primary";
}) {
  const styles = {
    neutral: "bg-surface-muted text-muted",
    accent: "bg-accent-soft text-accent-strong",
    primary: "bg-primary-soft text-primary",
  }[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${styles}`}>
      {children}
    </span>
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
  const anyBooked = slots.some((s) => s.status !== "open");
  const max = r.max_sessions ?? 1;
  const secondary = [r.role_domain, r.level, r.target_company].filter(Boolean).join(" · ");
  const shownSlots = slots.slice(0, 3);

  return (
    <Card className="overflow-hidden">
      {/* Zone 1 — Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-base font-semibold text-foreground sm:text-lg">
            {r.topic ?? "(untitled request)"}
          </h2>
          {secondary && <p className="mt-0.5 text-sm text-muted">{secondary}</p>}
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              isOpen && !expired
                ? "bg-conf-high-soft text-conf-high"
                : "bg-surface-muted text-subtle"
            }`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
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
      <div className="mt-4 rounded-xl bg-surface-muted px-3.5 py-3">
        <p className="text-xs font-medium text-subtle">Your availability</p>
        {slots.length === 0 ? (
          <p className="mt-1 text-sm text-muted">No times set.</p>
        ) : (
          <p className="mt-1 text-sm text-foreground">
            {shownSlots.map((s, i) => (
              <span key={i}>
                {i > 0 && <span className="text-subtle"> · </span>}
                {startLabel(s.start_time, tz)}–{endLabel(s.end_time, tz)}
              </span>
            ))}
            {slots.length > shownSlots.length && (
              <span className="text-subtle"> · +{slots.length - shownSlots.length} more</span>
            )}
          </p>
        )}
      </div>

      {/* Zone 3 — Signal strip (live, scannable; zeros de-emphasized) */}
      {isOpen && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {signal.potential > 0 && (
            <SignalPill tone="primary">
              <DotIcon /> {signal.potential} potential match{signal.potential === 1 ? "" : "es"}
            </SignalPill>
          )}
          {signal.raisedHands > 0 && (
            <SignalPill tone="accent">
              <HandIcon /> {signal.raisedHands} want to practice
            </SignalPill>
          )}
          <SignalPill tone="neutral">
            <span className="flex items-center gap-1.5">
              <span className="font-semibold text-foreground">
                {signal.filled} of {max}
              </span>
              booked
            </span>
            <span className="ml-1 inline-flex h-1.5 w-10 overflow-hidden rounded-full bg-border-strong" aria-hidden="true">
              <span
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.min(100, (signal.filled / max) * 100)}%` }}
              />
            </span>
          </SignalPill>
          {signal.pendingSent > 0 && (
            <span className="text-xs text-subtle">{signal.pendingSent} invited</span>
          )}
        </div>
      )}

      {/* Zone 4 — Actions */}
      {isOpen ? (
        <div className="mt-5 border-t border-border pt-4">
          <SuggestionsPanel requestId={r.id} />
          <div className="mt-3">
            <RequestActions requestId={r.id} status={r.status ?? "open"} anyBooked={anyBooked} />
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

function DotIcon() {
  return <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />;
}
function HandIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5" aria-hidden="true">
      <path d="M7 11V6.5a1.5 1.5 0 0 1 3 0V11" />
      <path d="M10 10.5V5a1.5 1.5 0 0 1 3 0v5.5" />
      <path d="M13 10.5V6.5a1.5 1.5 0 0 1 3 0V13" />
      <path d="M16 8.5a1.5 1.5 0 0 1 3 0v4.5a6 6 0 0 1-6 6h-1.5a5 5 0 0 1-3.6-1.5l-3-3a1.5 1.5 0 0 1 2.2-2L7 11.5" />
    </svg>
  );
}
