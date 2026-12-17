"use client";

import { FeedbackIcon } from "@/components/nav/icons";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { FEEDBACK_OPEN_EVENT } from "@/lib/product-feedback";

// Opens the "Send feedback" form, which sits once in the app frame
// (feedback-dialog.tsx). "row" is the sidebar's, "button" a page's own.
export function SendFeedbackButton({
  variant,
  children = "Send feedback",
  className,
}: {
  variant: "row" | "button";
  children?: React.ReactNode;
  className?: string;
}) {
  const open = () => window.dispatchEvent(new Event(FEEDBACK_OPEN_EVENT));

  if (variant === "row") {
    return (
      <button
        type="button"
        onClick={open}
        className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm font-medium text-sidebar-fg transition-colors hover:bg-sidebar-hover hover:text-sidebar-fg-active"
      >
        <FeedbackIcon className="h-5 w-5 shrink-0" />
        <span className="flex-1">{children}</span>
      </button>
    );
  }
  return (
    <button type="button" onClick={open} className={cn(buttonClasses("secondary", "sm"), className)}>
      <FeedbackIcon className="h-4 w-4 shrink-0" />
      {children}
    </button>
  );
}
