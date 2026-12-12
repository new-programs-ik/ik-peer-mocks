import { cn } from "./cn";

// The result of an action, shown next to where it happened. One component so
// every screen says it the same way and screen readers hear it: an error is
// announced at once (role="alert"), anything else politely (role="status").
// Renders nothing when there is no message.

const TONES = {
  error: "text-danger",
  success: "text-success",
  info: "text-muted",
} as const;

export function InlineMessage({
  tone = "error",
  size = "sm",
  className,
  children,
}: {
  tone?: keyof typeof TONES;
  // "xs" for a message that sits beside small controls on a card.
  size?: "sm" | "xs";
  className?: string;
  children?: React.ReactNode;
}) {
  if (children === null || children === undefined || children === false || children === "") return null;
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      // Focusable from code only, so a failed form can move the keyboard here.
      tabIndex={-1}
      className={cn(size === "xs" ? "text-xs" : "text-sm", "outline-none", TONES[tone], className)}
    >
      {children}
    </p>
  );
}
