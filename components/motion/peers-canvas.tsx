"use client";

import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/motion";

// "Peers connecting": dots drift slowly and a line appears between two that
// come close, like learners finding partners. Decoration for the sign-in
// page's navy panel only. It fills its parent, sits behind the content, lets
// every click through, and is hidden from screen readers. It pauses when off
// screen; with "reduce motion" on it draws one still picture.
const LINK_PX = 110; // two dots closer than this are joined
const PULL_PX = 120; // dots this close to the mouse lean towards it
const AREA_PER_DOT = 9000; // one dot per this many square pixels...
const MIN_DOTS = 24;
const MAX_DOTS = 90; // ...within these limits

type Dot = { x: number; y: number; vx: number; vy: number };

export function PeersCanvas({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !host || !ctx) return;

    const still = prefersReducedMotion();
    let w = 0;
    let h = 0;
    let dots: Dot[] = [];
    let frame = 0;
    let visible = true;
    let mouseX = -1;
    let mouseY = -1;

    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1;
      for (let i = 0; i < dots.length; i++) {
        for (let j = i + 1; j < dots.length; j++) {
          const a = dots[i];
          const b = dots[j];
          const dist = Math.hypot(a.x - b.x, a.y - b.y);
          if (dist < LINK_PX) {
            ctx.strokeStyle = `rgba(143,163,184,${((1 - dist / LINK_PX) * 0.5).toFixed(3)})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }
      ctx.fillStyle = "#4da8f7";
      for (const d of dots) {
        ctx.beginPath();
        ctx.arc(d.x, d.y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const step = () => {
      for (const d of dots) {
        if (mouseX >= 0) {
          const dx = mouseX - d.x;
          const dy = mouseY - d.y;
          const dist = Math.hypot(dx, dy);
          if (dist < PULL_PX && dist > 1) {
            d.x += (dx / dist) * 0.25;
            d.y += (dy / dist) * 0.25;
          }
        }
        d.x += d.vx;
        d.y += d.vy;
        // Off one edge, back in at the opposite one.
        if (d.x < -5) d.x = w + 5;
        if (d.x > w + 5) d.x = -5;
        if (d.y < -5) d.y = h + 5;
        if (d.y > h + 5) d.y = -5;
      }
      draw();
      frame = visible ? requestAnimationFrame(step) : 0;
    };
    const run = () => {
      if (!frame && visible && !still) frame = requestAnimationFrame(step);
    };

    // Fit the drawing to the panel (and to sharp screens), keeping the dots.
    const size = () => {
      const box = host.getBoundingClientRect();
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      w = box.width;
      h = box.height;
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      const want = Math.max(MIN_DOTS, Math.min(MAX_DOTS, Math.round((w * h) / AREA_PER_DOT)));
      while (dots.length < want) {
        dots.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.36,
          vy: (Math.random() - 0.5) * 0.36,
        });
      }
      dots = dots.slice(0, want);
      draw();
    };

    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const box = host.getBoundingClientRect();
      mouseX = e.clientX - box.left;
      mouseY = e.clientY - box.top;
    };
    const leave = () => {
      mouseX = mouseY = -1;
    };

    size();
    const resize = new ResizeObserver(size);
    resize.observe(host);
    const watch = new IntersectionObserver((entries) => {
      visible = entries[0]?.isIntersecting ?? true;
      run();
    });
    watch.observe(host);
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerleave", leave);
    run();

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      watch.disconnect();
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
    };
  }, []);

  return (
    <canvas
      ref={ref}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className ?? ""}`}
    />
  );
}
