"use client";

import { cn } from "@/components/ui/cn";
import { pop } from "@/lib/motion";

// One tappable choice: a day, a part of the day, or a start time. Same look as
// the interview-type chips. aria-pressed tells assistive tech which is chosen.
// It sinks while pressed and springs once when it becomes the chosen one.
export function TimeChip({
  on = false,
  disabled = false,
  onClick,
  children,
}: {
  on?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={(e) => {
        if (!on) pop(e.currentTarget);
        onClick();
      }}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium",
        "transition-[color,background-color,border-color,scale] duration-150 active:scale-[0.93]",
        on
          ? "border-primary bg-primary text-on-primary"
          : "border-border-strong bg-surface text-foreground",
        !on && !disabled && "hover:border-foreground/40 hover:bg-surface-muted",
        disabled && "cursor-not-allowed opacity-40 active:scale-100",
      )}
    >
      {children}
    </button>
  );
}
