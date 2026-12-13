"use client";

import { useSyncExternalStore } from "react";
import { cn } from "./cn";
import { Flap } from "./flap";
import { countdownParts } from "@/lib/training-stats";
import { digitSlots, hasDigits } from "@/lib/motion";

// A shared 15-second clock. Server render + hydration use `serverNow` (passed
// from the server), so the first paint matches; the browser then ticks.
const STEP_MS = 15_000;
function subscribe(onTick: () => void) {
  const id = setInterval(onTick, STEP_MS);
  return () => clearInterval(id);
}
function getSnapshot(): number {
  return Math.floor(Date.now() / STEP_MS) * STEP_MS;
}

// Big scoreboard countdown to a session start ("22:14 hours to go", "40
// minutes to go", "Live"). The digits are flip-board tiles: when the time
// changes (once a minute at most) the digits that changed flip over. Words
// ("Live", "Done") are plain text.
export function Countdown({
  startIso,
  endIso,
  serverNow,
  className,
  size = "lg",
}: {
  startIso: string;
  endIso?: string | null;
  serverNow: number;
  className?: string;
  size?: "md" | "lg";
}) {
  const now = useSyncExternalStore(subscribe, getSnapshot, () => serverNow);
  const parts = countdownParts(
    new Date(startIso).getTime(),
    endIso ? new Date(endIso).getTime() : null,
    now,
  );
  const sizeClass = size === "lg" ? "text-4xl sm:text-6xl" : "text-4xl";
  const slots = digitSlots(parts.big);
  return (
    <div className={cn("leading-none", className)} aria-live="off">
      {hasDigits(parts.big) ? (
        <div className={cn("num font-semibold", sizeClass)}>
          {/* The tiles repeat each digit (top and bottom half), so screen
              readers get the plain text instead. */}
          <span className="sr-only">{parts.big}</span>
          <span className="flap-board" aria-hidden="true">
            {slots.map((s, i) =>
              // Keyed from the right: "1:00" becoming "59" keeps the last two tiles.
              s.digit ? (
                <Flap key={slots.length - i} ch={s.ch} />
              ) : (
                <span key={slots.length - i} className="flap-colon">
                  {s.ch}
                </span>
              ),
            )}
          </span>
        </div>
      ) : (
        <div className={cn("num font-semibold", sizeClass, parts.live && "animate-pulse")}>{parts.big}</div>
      )}
      <div className="mt-2 text-sm font-medium text-hero-muted">{parts.label}</div>
    </div>
  );
}
