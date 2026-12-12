"use client";

import { useState } from "react";
import {
  CUSTOM_LENGTHS,
  CUSTOM_START_HOURS,
  DAY_PARTS,
  dayOptions,
  endsAfter,
  hourLabel,
  makeWindow,
  momentLabel,
  overlapsAny,
  startsBefore,
  timeRangeLabel,
  windowLabel,
  type Window,
} from "./availability";
import { TimeChip } from "./time-chip";

// How many day buttons show before "Later days".
const VISIBLE_DAYS = 8;

const sameWindow = (a: Window, b: Window) =>
  a.date === b.date &&
  a.startH === b.startH &&
  a.startM === b.startM &&
  a.endH === b.endH &&
  a.endM === b.endM;

// "When are you free?" for the create and edit request forms. Tap a day, then
// a part of that day; or "Other time" for a start hour and a length. Everything
// is in the learner's own time zone (tz). The chosen free times are listed
// underneath and can be removed.
export function AvailabilityWindows({
  windows,
  onChange,
  errors,
  tz,
  maxWindows,
  latestEnd,
  fixed,
}: {
  windows: Window[];
  onChange: (w: Window[]) => void;
  errors: Record<number, string>;
  tz: string;
  maxWindows: number;
  // Editing an existing request: when it expires. A new free time must end by
  // then, so later days and times are not offered.
  latestEnd?: string | null;
  // Editing: free times that exist but are not listed because they have already
  // started. A new time must not overlap them.
  fixed?: Window[];
}) {
  // "Now" is fixed when the form opens, so the days and the greyed-out times
  // don't shift while someone is choosing.
  const [now] = useState(() => Date.now());
  const untilMs = latestEnd ? new Date(latestEnd).getTime() : null;
  const days = dayOptions(tz, now, untilMs);

  const [day, setDay] = useState("");
  const [allDays, setAllDays] = useState(false);
  const [other, setOther] = useState(false);
  const [startHour, setStartHour] = useState<number | null>(null);
  const [note, setNote] = useState<string | null>(null);

  function add(w: Window) {
    if (windows.some((x) => sameWindow(x, w))) {
      setNote("You already added that time.");
      return;
    }
    if (overlapsAny(windows, w, tz)) {
      setNote("That overlaps a time you already added.");
      return;
    }
    if (fixed && overlapsAny(fixed, w, tz)) {
      setNote("That overlaps a free time of yours that has already started.");
      return;
    }
    if (untilMs !== null && endsAfter(w, tz, untilMs)) {
      setNote("That ends after this request expires. Pick an earlier time.");
      return;
    }
    if (windows.length >= maxWindows) {
      setNote(`You can add up to ${maxWindows} free times. Remove one to add another.`);
      return;
    }
    setNote(null);
    onChange([...windows, w]);
  }

  function pickPart(startH: number, endH: number) {
    if (!day) {
      setNote("Pick a day first.");
      return;
    }
    add(makeWindow(day, startH, (endH - startH) * 60));
  }

  function pickLength(minutes: number) {
    if (!day) {
      setNote("Pick a day first.");
      return;
    }
    if (startHour === null) {
      setNote("Pick a start time first.");
      return;
    }
    add(makeWindow(day, startHour, minutes));
    setStartHour(null);
  }

  function remove(i: number) {
    setNote(null);
    onChange(windows.filter((_, idx) => idx !== i));
  }

  const started = (hour: number) => day !== "" && startsBefore(day, hour, tz, now);
  // Would a free time of this length, from this hour on the chosen day, run
  // past the request's expiry?
  const tooLate = (hour: number, minutes: number) =>
    untilMs !== null && day !== "" && endsAfter(makeWindow(day, hour, minutes), tz, untilMs);
  const shortest = CUSTOM_LENGTHS[0].minutes;
  const shownDays = allDays ? days : days.slice(0, VISIBLE_DAYS);

  return (
    <div>
      {latestEnd && (
        <p className="mb-3 rounded-md bg-surface-muted px-3 py-2 text-xs text-muted">
          This request is open until <span className="font-medium text-foreground">{momentLabel(latestEnd, tz)}</span>.
          A free time you add must end by then. For later times, post a new request.
        </p>
      )}
      <p className="text-xs font-medium text-subtle">1. Which day?</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {shownDays.map((d) => (
          <TimeChip
            key={d.ymd}
            on={day === d.ymd}
            onClick={() => {
              setDay(d.ymd);
              setStartHour(null);
              setNote(null);
            }}
          >
            {d.label}
          </TimeChip>
        ))}
        {!allDays && days.length > VISIBLE_DAYS && (
          <button
            type="button"
            onClick={() => setAllDays(true)}
            className="px-1 text-sm font-medium text-primary hover:underline"
          >
            Later days
          </button>
        )}
      </div>

      <p className="mt-4 text-xs font-medium text-subtle">2. When that day?</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {DAY_PARTS.map((p) => (
          <TimeChip
            key={p.key}
            disabled={started(p.startH) || tooLate(p.startH, (p.endH - p.startH) * 60)}
            onClick={() => pickPart(p.startH, p.endH)}
          >
            {p.label}
            <span className="font-normal opacity-80">
              {timeRangeLabel(makeWindow("2000-01-01", p.startH, (p.endH - p.startH) * 60))}
            </span>
          </TimeChip>
        ))}
        <TimeChip
          on={other}
          onClick={() => {
            setOther(!other);
            setStartHour(null);
            setNote(null);
          }}
        >
          Other time
        </TimeChip>
      </div>

      {other && (
        <div className="mt-3 rounded-md border border-border p-3">
          <p className="text-xs font-medium text-subtle">Start</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {CUSTOM_START_HOURS.map((h) => (
              <TimeChip
                key={h}
                on={startHour === h}
                disabled={started(h) || tooLate(h, shortest)}
                onClick={() => {
                  setStartHour(h);
                  setNote(null);
                }}
              >
                {hourLabel(h)}
              </TimeChip>
            ))}
          </div>
          <p className="mt-3 text-xs font-medium text-subtle">Free for</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {CUSTOM_LENGTHS.map((l) => (
              <TimeChip
                key={l.minutes}
                disabled={startHour !== null && tooLate(startHour, l.minutes)}
                onClick={() => pickLength(l.minutes)}
              >
                {l.label}
              </TimeChip>
            ))}
          </div>
        </div>
      )}

      {note && (
        <p className="mt-2 text-xs text-danger" role="status">
          {note}
        </p>
      )}

      <p className="mt-5 text-xs font-medium text-subtle">
        Your free times ({windows.length} of {maxWindows})
      </p>
      {windows.length === 0 ? (
        <p className="mt-2 text-sm text-muted">None yet. Pick a day and a time above.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {windows.map((w, i) => (
            <li key={`${w.date}-${w.startH}${w.startM}-${w.endH}${w.endM}`}>
              <div className="inline-flex items-center gap-1 rounded-md border border-border-strong bg-surface-muted py-1 pl-3 pr-1 text-sm text-foreground">
                <span>{windowLabel(w)}</span>
                <button
                  type="button"
                  onClick={() => remove(i)}
                  aria-label={`Remove ${windowLabel(w)}`}
                  className="rounded px-2 py-1 text-base leading-none text-subtle hover:bg-surface hover:text-foreground"
                >
                  ×
                </button>
              </div>
              {errors[i] && <p data-field-error className="mt-1 text-xs text-danger">{errors[i]}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
