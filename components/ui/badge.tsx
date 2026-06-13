import type { HTMLAttributes } from "react";
import { cn } from "./cn";

// Color-coded confidence badge. A leading dot reinforces meaning beyond color
// (accessibility: don't rely on color alone). Token-driven tints.
export type Confidence = "high" | "medium" | "low";

const STYLES: Record<Confidence, string> = {
  high: "bg-conf-high-soft text-conf-high",
  medium: "bg-conf-med-soft text-conf-med",
  low: "bg-conf-low-soft text-conf-low",
};

export function Badge({
  level,
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { level: Confidence }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize",
        STYLES[level],
        className,
      )}
      {...props}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {level} confidence
    </span>
  );
}
