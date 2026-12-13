"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/motion";

const COLORS = ["#1a6fd1", "#4da8f7", "#9bd0fb", "#3dd68c", "#0e4c94", "#f2b544"];
const BURST_MS = 1700;

// One burst of confetti from the point (x, y) of the window. It is drawn on its
// own layer above the page, lets every click through, and removes itself when
// done. Returns a function that stops it early.
function confettiBurst(x: number, y: number): () => void {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  const w = window.innerWidth;
  const h = window.innerHeight;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = w * scale;
  canvas.height = h * scale;
  canvas.setAttribute("aria-hidden", "true");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:60";
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  document.body.appendChild(canvas);

  const pieces = Array.from({ length: 90 }, (_, i) => {
    const angle = Math.random() * Math.PI * 2;
    const speed = 2.5 + Math.random() * 6;
    return {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 4,
      turn: Math.random() * 6.28,
      spin: (Math.random() - 0.5) * 0.4,
      w: 5 + Math.random() * 5,
      h: 3 + Math.random() * 4,
      color: COLORS[i % COLORS.length],
    };
  });

  let frame = 0;
  const started = performance.now();
  const stop = () => {
    cancelAnimationFrame(frame);
    canvas.remove();
  };
  const draw = (now: number) => {
    const k = (now - started) / BURST_MS;
    ctx.clearRect(0, 0, w, h);
    if (k >= 1) return stop();
    for (const p of pieces) {
      p.vx *= 0.985;
      p.vy = p.vy * 0.985 + 0.28;
      p.x += p.vx;
      p.y += p.vy;
      p.turn += p.spin;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.turn);
      ctx.globalAlpha = Math.max(0, 1 - k * k);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);
  return stop;
}

// The moment a mock is booked: a tick that draws itself and one burst of
// confetti from it. Used for bookings only, so it stays special. With "reduce
// motion" on, the tick is simply there and there is no confetti.
export function BookedMoment({ className }: { className?: string }) {
  const tick = useRef<SVGSVGElement>(null);

  useEffect(() => {
    const el = tick.current;
    if (!el || prefersReducedMotion()) return;
    const box = el.getBoundingClientRect();
    return confettiBurst(box.left + box.width / 2, box.top + box.height / 2);
  }, []);

  return (
    <svg ref={tick} viewBox="0 0 52 52" className={`booked-tick ${className ?? "mx-auto h-12 w-12"}`} aria-hidden="true">
      <circle cx="26" cy="26" r="23" />
      <path d="M15 27l8 8 15-17" />
    </svg>
  );
}
