import type { HTMLAttributes } from "react";
import { cn } from "./cn";

// Small neutral pill for reasons / skills. Presentational only.
export function Tag({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-sm bg-surface-muted px-2 py-0.5 text-xs font-medium text-muted",
        className,
      )}
      {...props}
    />
  );
}
