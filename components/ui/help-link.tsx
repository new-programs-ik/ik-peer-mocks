import Link from "next/link";
import { cn } from "./cn";

// A small "how this works" link to one part of the Help page (an id there:
// "numbers", "faq-suggestions", ...). It opens in a new tab, so whatever the
// person was in the middle of (a form, a confirm step) stays as it is.
export function HelpLink({
  to,
  children,
  className,
}: {
  to: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={`/help#${to}`}
      target="_blank"
      rel="noopener noreferrer"
      className={cn("text-xs font-medium text-primary underline-offset-4 hover:underline", className)}
    >
      {children}
      <span className="sr-only"> (opens Help in a new tab)</span>
    </Link>
  );
}
