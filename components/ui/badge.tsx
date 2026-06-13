import type { HTMLAttributes } from "react";
import { cn } from "./cn";

// Color-coded confidence badge with four levels reading as a gradient:
// High (green) → Medium (blue) → Fair (amber) → Low (gray). A leading dot
// reinforces meaning beyond color (don't rely on color alone). Token-driven.
export type Confidence = "High" | "Medium" | "Fair" | "Low";

const STYLES: Record<Confidence, string> = {
  High: "bg-conf-high-soft text-conf-high",
  Medium: "bg-conf-med-soft text-conf-med",
  Fair: "bg-conf-fair-soft text-conf-fair",
  Low: "bg-conf-low-soft text-conf-low",
};

export function Badge({
  level,
  className,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { level: Confidence }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold",
        STYLES[level],
        className,
      )}
      {...props}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {level}
    </span>
  );
}
