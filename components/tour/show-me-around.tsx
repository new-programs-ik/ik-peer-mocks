"use client";

import { usePathname } from "next/navigation";
import { CompassIcon } from "@/components/nav/icons";
import { TOUR_START_EVENT, toursFor } from "@/lib/tours";

// "Show me around": starts the tour of the page it is on (tour-host.tsx listens
// for the event). Only on pages that have a tour. "row" sits in the sidebar,
// "icon" in a top bar (phones, and the profile form, which has no menu).
export function ShowMeAround({ variant }: { variant: "row" | "icon" }) {
  const pathname = usePathname() || "/";
  if (toursFor(pathname).length === 0) return null;
  const start = () => window.dispatchEvent(new Event(TOUR_START_EVENT));

  if (variant === "row") {
    return (
      <button
        type="button"
        data-tour="around"
        onClick={start}
        className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm font-medium text-sidebar-fg transition-colors hover:bg-sidebar-hover hover:text-sidebar-fg-active"
      >
        <CompassIcon className="h-5 w-5 shrink-0" />
        <span className="flex-1">Show me around</span>
      </button>
    );
  }
  return (
    <button
      type="button"
      data-tour="around"
      onClick={start}
      aria-label="Show me around"
      title="Show me around"
      className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-sidebar-fg transition-colors hover:bg-sidebar-hover hover:text-sidebar-fg-active"
    >
      <CompassIcon className="h-5 w-5" />
    </button>
  );
}
