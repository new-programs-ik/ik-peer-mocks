"use client";

import { useEffect, useRef } from "react";
import { EASE, canAnimate, digitSlots, stripShift } from "@/lib/motion";

function format(n: number, decimals: number, pad: number): string {
  const s = n.toFixed(decimals);
  return pad > 0 ? s.padStart(pad, "0") : s;
}

// A number that rolls like an odometer. Each digit is a window over a strip of
// 0-9 (drawn by CSS, see `.od` in globals.css); the strip slides to the digit.
// When the number first appears every digit rolls up from 0; when the value
// changes later, each digit rolls from the old one to the new one.
// The real value is server-rendered as text for screen readers, copy/paste and
// no-JS (the strips are decoration). Under "reduce motion" nothing rolls.
export function CountUp({
  value,
  decimals = 0,
  pad = 0,
  durationMs = 750,
  className,
}: {
  value: number;
  decimals?: number;
  pad?: number;
  durationMs?: number;
  className?: string;
}) {
  const text = format(value, decimals, pad);
  const ref = useRef<HTMLSpanElement>(null);

  // First appearance only. (Later changes are eased by the strip's CSS transition.)
  useEffect(() => {
    const anims: Animation[] = [];
    ref.current?.querySelectorAll<HTMLElement>(".od-s").forEach((strip) => {
      const to = strip.style.transform;
      if (!canAnimate(strip) || !to || to === "translateY(0%)") return;
      anims.push(
        strip.animate([{ transform: "translateY(0%)" }, { transform: to }], { duration: durationMs, easing: EASE }),
      );
    });
    return () => anims.forEach((a) => a.cancel());
  }, [durationMs]);

  const slots = digitSlots(text);
  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span ref={ref} className="odo" aria-hidden="true">
        {slots.map((s, i) => {
          // Counted from the right, so the ones digit keeps its strip when the
          // number gains a digit.
          const key = slots.length - i;
          return s.digit ? (
            <span key={key} className="od">
              <span className="od-s" style={{ transform: `translateY(${stripShift(s.ch)}%)` }} />
            </span>
          ) : (
            <span key={key}>{s.ch}</span>
          );
        })}
      </span>
    </span>
  );
}
