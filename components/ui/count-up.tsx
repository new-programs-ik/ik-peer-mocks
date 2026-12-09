"use client";

import { useEffect, useRef } from "react";

function format(n: number, decimals: number, pad: number): string {
  const s = n.toFixed(decimals);
  return pad > 0 ? s.padStart(pad, "0") : s;
}

// A number that counts up from 0 when it first appears. The final value is
// server-rendered (correct with no JS); the animation only rewrites the text
// in the browser, and is skipped under prefers-reduced-motion.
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
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / durationMs);
      const eased = 1 - Math.pow(1 - p, 3);
      el.textContent = format(value * eased, decimals, pad);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, decimals, pad, durationMs]);

  return (
    <span ref={ref} className={className}>
      {format(value, decimals, pad)}
    </span>
  );
}
