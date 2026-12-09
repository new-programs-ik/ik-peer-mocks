import type { HTMLAttributes } from "react";
import { cn } from "./cn";

// Flat padded surface with a hairline border. Presentational only.
// `interactive` adds a hover border + soft lift (for clickable cards).
export function Card({
  className,
  interactive,
  ...props
}: HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        "rounded-md border border-border bg-surface p-5",
        interactive &&
          "transition-all duration-200 hover:border-border-strong hover:shadow-card-hover",
        className,
      )}
      {...props}
    />
  );
}
