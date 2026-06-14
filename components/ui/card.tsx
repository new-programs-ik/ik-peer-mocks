import type { HTMLAttributes } from "react";
import { cn } from "./cn";

// Padded surface with a hairline border + soft warm depth. Presentational only.
// `interactive` adds a gentle hover lift (for clickable cards).
export function Card({
  className,
  interactive,
  ...props
}: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-2xl border border-border bg-surface p-5 shadow-card",
        interactive &&
          "transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover",
        className,
      )}
      {...props}
    />
  );
}
