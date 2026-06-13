import type { HTMLAttributes } from "react";
import { cn } from "./cn";

// Padded surface with a hairline border + subtle shadow. Presentational only.
export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-xl border border-border bg-surface p-5 shadow-sm",
        className,
      )}
      {...props}
    />
  );
}
