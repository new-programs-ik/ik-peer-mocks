"use client";

import { useSyncExternalStore } from "react";
import { cn } from "./cn";
import { countdownParts } from "@/lib/training-stats";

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
// minutes to go", "Live").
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
  return (
    <div className={cn("leading-none", className)} aria-live="off">
      <div
        className={cn(
          "num font-semibold",
          size === "lg" ? "text-6xl sm:text-7xl" : "text-5xl",
          parts.live && "animate-pulse",
        )}
      >
        {parts.big}
      </div>
      <div className="mt-2 text-sm font-medium text-hero-muted">{parts.label}</div>
    </div>
  );
}
