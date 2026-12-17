"use client";

import { useEffect, useRef, useState } from "react";
import { TourPicture } from "@/components/tour/tour-picture";
import type { TourPicture as Name } from "@/lib/tours";

// A moving picture beside one of Help's five steps (the same pictures as the
// page tours). It waits, paused, until it is mostly on the screen, then plays
// once; "Play again" replays it. Under "reduce motion" it shows its last frame
// at once (.pic-wait in globals.css).
export function HelpPicture({ name }: { name: Name }) {
  const ref = useRef<HTMLDivElement>(null);
  const [waiting, setWaiting] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const seen = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setWaiting(false);
          seen.disconnect();
        }
      },
      { threshold: 0.6 },
    );
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  return (
    <div ref={ref} className={waiting ? "pic-wait" : undefined}>
      <TourPicture name={name} />
    </div>
  );
}
