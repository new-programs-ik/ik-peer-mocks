"use client";

import { useSyncExternalStore } from "react";
import { cn } from "@/components/ui/cn";
import { SunIcon, MoonIcon } from "./icons";
import { THEME_COOKIE, THEME_COOKIE_MAX_AGE, type Theme } from "@/lib/theme";

// The current theme is whatever data-theme says on <html> (set before paint by
// the boot script in app/layout.tsx); re-read whenever that attribute changes.
function subscribe(onChange: () => void) {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}
function getSnapshot(): Theme {
  return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
}
function getServerSnapshot(): Theme | null {
  return null; // unknown on the server — render a neutral placeholder
}

// Sun/moon switch. Flips data-theme immediately and saves the choice in a
// cookie so the server renders it next time (no flash). Before the first click
// the device setting applies.
export function ThemeToggle({
  className,
  tone = "sidebar",
}: {
  className?: string;
  tone?: "sidebar" | "page";
}) {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  function toggle() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; samesite=lax`;
  }

  const label = theme === "dark" ? "Switch to light theme" : "Switch to dark theme";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-9 w-9 items-center justify-center rounded-md transition-colors",
        tone === "sidebar"
          ? "text-sidebar-fg hover:bg-sidebar-hover hover:text-sidebar-fg-active"
          : "text-muted hover:bg-surface-muted hover:text-foreground",
        className,
      )}
    >
      {theme === "dark" ? (
        <SunIcon className="h-5 w-5" />
      ) : theme === "light" ? (
        <MoonIcon className="h-5 w-5" />
      ) : (
        <span className="h-5 w-5" aria-hidden="true" />
      )}
    </button>
  );
}
