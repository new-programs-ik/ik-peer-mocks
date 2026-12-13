import { cn } from "./cn";

// A block that slides open and closed (see `.collapse-y` in globals.css). What
// is inside stays mounted while closed, so it keeps its state; it is hidden
// from the keyboard and screen readers until opened. No JavaScript involved:
// the open/closed class drives a CSS transition.
export function Collapse({
  open,
  id,
  className,
  children,
}: {
  open: boolean;
  id?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div id={id} className={cn("collapse-y", open && "is-open", className)}>
      <div>{children}</div>
    </div>
  );
}
