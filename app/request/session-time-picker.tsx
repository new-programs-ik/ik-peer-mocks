"use client";

import { useState } from "react";
import { MAX_VISIBLE_STARTS, formatRange, sameInstant, sessionEndIso, startChoices } from "./availability";
import { TimeChip } from "./time-chip";

export type PickableSlot = { id: string; start_time: string; end_time: string };

// Booking a mock: every free window is a block with its possible 90-minute
// starts as buttons (viewer's time zone). One tap picks the window and the
// start together; the line underneath confirms the exact 90 minutes.
export function SessionTimePicker({
  slots,
  tz,
  slotId,
  start,
  onPick,
  summaryLabel = "Your mock",
  currentStart = null,
}: {
  slots: PickableSlot[];
  tz: string;
  slotId: string; // the chosen window ("" = none yet)
  start: string; // the chosen start, UTC ISO ("" = none yet)
  onPick: (slotId: string, startIso: string) => void;
  summaryLabel?: string;
  // Rescheduling only: the mock's present start. It is shown greyed out, because
  // "moving" a mock to the time it already has would change nothing.
  currentStart?: string | null;
}) {
  // "Now" is fixed when the picker appears, so the offered starts don't shift
  // while someone is choosing.
  const [now] = useState(() => Date.now());
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  // Rescheduling: is there anything to move to besides the time it already has?
  const nothingElse =
    !!currentStart &&
    !slots.some((s) =>
      startChoices(s.start_time, s.end_time, tz, now).some((c) => !sameInstant(c.value, currentStart)),
    );

  return (
    <div>
      <div className="space-y-3">
        {slots.map((s) => {
          const choices = startChoices(s.start_time, s.end_time, tz, now);
          const showAll = expanded[s.id] === true || choices.length <= MAX_VISIBLE_STARTS;
          const visible = showAll ? choices : choices.slice(0, MAX_VISIBLE_STARTS);
          const firstDay = choices[0]?.day;
          return (
            <div key={s.id} className="rounded-md border border-border p-3">
              <p className="text-sm font-medium text-foreground">
                {formatRange(s.start_time, s.end_time, tz)}
              </p>
              {choices.length === 0 ? (
                <p className="mt-2 text-xs text-warning">
                  No 90-minute start fits in this time any more.
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {visible.map((c) => {
                    const isCurrent = sameInstant(c.value, currentStart);
                    // After midnight in the viewer's zone: say which day.
                    const label = c.day !== firstDay ? `${c.day.slice(0, 3)} ${c.time}` : c.time;
                    return (
                      <TimeChip
                        key={c.value}
                        on={slotId === s.id && start === c.value}
                        disabled={isCurrent}
                        onClick={() => onPick(s.id, c.value)}
                      >
                        {isCurrent ? `${label} · current` : label}
                      </TimeChip>
                    );
                  })}
                  {!showAll && (
                    <button
                      type="button"
                      onClick={() => setExpanded((e) => ({ ...e, [s.id]: true }))}
                      className="px-1 text-sm font-medium text-primary hover:underline"
                    >
                      More times
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {nothingElse && (
        <p className="mt-3 text-xs text-muted">No other start time is free for this mock right now.</p>
      )}
      {start && (
        <p className="mt-3 text-sm text-foreground">
          {summaryLabel}:{" "}
          <span className="font-medium">{formatRange(start, sessionEndIso(start), tz)}</span>
        </p>
      )}
    </div>
  );
}
