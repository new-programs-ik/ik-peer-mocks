"use client";

import { useState } from "react";
import type { TourPicture as Name } from "@/lib/tours";

// Small moving pictures for tour cards: they show what will happen on a page
// that is still empty. Each plays once, in under five seconds, and stays on its
// last frame; "Play again" restarts it. Under "reduce motion" only the last
// frame is shown. Screen readers get one sentence instead.

const SAYS: Record<Name, string> = {
  swap: "You interview your partner for 45 minutes, then you swap roles for 45 more.",
};

function Person({ label, me = false, first, then }: { label: string; me?: boolean; first: string; then: string }) {
  return (
    <span className="grid justify-items-center gap-1.5">
      <span
        className={`grid h-11 w-11 place-content-center rounded-full text-sm font-semibold ${
          me ? "bg-primary text-on-primary" : "bg-primary-soft text-primary"
        }`}
      >
        {label}
      </span>
      {/* The two roles sit on top of each other; half-way one replaces the other. */}
      <span className="grid justify-items-center text-[13px] font-semibold text-foreground [&>*]:[grid-area:1/1]">
        <span className="tour-go" style={{ "--d": "2.1s" } as React.CSSProperties}>{first}</span>
        <span className="tour-come" style={{ "--d": "2.2s" } as React.CSSProperties}>{then}</span>
      </span>
    </span>
  );
}

function Swap() {
  return (
    <>
      <span className="grid grid-cols-[1fr_auto_1fr] items-center justify-items-center gap-2">
        <Person label="You" me first="Interviewer" then="Candidate" />
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6 text-subtle">
          <path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5" />
        </svg>
        <Person label="DK" first="Candidate" then="Interviewer" />
      </span>
      <span className="block h-[7px] overflow-hidden rounded bg-border">
        <span className="tour-fill block h-full bg-primary" />
      </span>
      <span className="-mt-1 flex justify-between text-xs text-subtle">
        <span>Start</span>
        <span>45 min: swap</span>
        <span>90 min</span>
      </span>
    </>
  );
}

export function TourPicture({ name }: { name: Name }) {
  // A new key draws the picture afresh, which plays it from the start.
  const [round, setRound] = useState(0);
  return (
    <div className="grid gap-1">
      <div role="img" aria-label={SAYS[name]} className="rounded-md bg-surface-muted p-3.5">
        <div key={round} aria-hidden="true" className="grid gap-2.5">
          {name === "swap" && <Swap />}
        </div>
      </div>
      <button
        key={`again-${round}`}
        type="button"
        onClick={() => setRound((r) => r + 1)}
        className="tour-again justify-self-end rounded-sm text-xs font-semibold text-subtle hover:text-foreground hover:underline motion-reduce:hidden"
      >
        Play again
      </button>
    </div>
  );
}
