import { cn } from "@/components/ui/cn";

// One tappable choice: a day, a part of the day, or a start time. Same look as
// the interview-type chips. aria-pressed tells assistive tech which is chosen.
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
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-3 py-2 text-sm font-medium transition-colors",
        on
          ? "border-primary bg-primary text-on-primary"
          : "border-border-strong bg-surface text-foreground",
        !on && !disabled && "hover:border-foreground/40 hover:bg-surface-muted",
        disabled && "cursor-not-allowed opacity-40",
      )}
    >
      {children}
    </button>
  );
}
