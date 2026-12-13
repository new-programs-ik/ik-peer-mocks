"use client";

import { useState, useSyncExternalStore } from "react";
import { cn } from "@/components/ui/cn";
import { SunIcon, MoonIcon } from "./icons";
import { THEME_COOKIE, THEME_COOKIE_MAX_AGE, type Theme } from "@/lib/theme";
import { prefersReducedMotion, revealRadius } from "@/lib/motion";

// Moves the page to the other theme and remembers the choice.
function applyTheme(next: Theme) {
  document.documentElement.setAttribute("data-theme", next);
  document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=${THEME_COOKIE_MAX_AGE}; samesite=lax`;
}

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

// Sun/moon switch. Flips data-theme and saves the choice in a cookie so the
// server renders it next time (no flash). Before the first click the device
// setting applies.
// The new theme spreads from the button as a growing circle, where the browser
// can do that (a "view transition"); elsewhere, and under "reduce motion", the
// theme simply changes. The icon turns as it swaps.
export function ThemeToggle({
  className,
  tone = "sidebar",
}: {
  className?: string;
  tone?: "sidebar" | "page";
}) {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  // The icon only turns once the switch has been used, not on every page load.
  const [used, setUsed] = useState(false);

  function toggle(e: React.MouseEvent<HTMLButtonElement>) {
    const next: Theme = theme === "dark" ? "light" : "dark";
    const root = document.documentElement;
    setUsed(true);
    if (typeof document.startViewTransition !== "function" || prefersReducedMotion()) {
      applyTheme(next);
      return;
    }
    // The circle starts at the middle of the button and must reach the
    // farthest corner of the window.
    const box = e.currentTarget.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const radius = revealRadius(x, y, window.innerWidth, window.innerHeight);
    root.classList.add("theme-reveal");
    const transition = document.startViewTransition(() => applyTheme(next));
    transition.ready
      .then(() => {
        root.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 540, easing: "cubic-bezier(0.4, 0, 0.2, 1)", pseudoElement: "::view-transition-new(root)" },
        );
      })
      // The browser skipped the transition (e.g. the tab is in the background):
      // the theme has still changed, there is just nothing to animate.
      .catch(() => {});
    const done = () => root.classList.remove("theme-reveal");
    transition.finished.then(done, done);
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
      {/* Both icons sit on top of each other; the one not in use is turned
          away and faded out (`.theme-icon`). Neither shows until the theme is
          known in the browser. */}
      <span className="relative block h-5 w-5" aria-hidden="true">
        <span className={cn("theme-icon absolute inset-0", used && "is-live")} data-off={theme === "dark" ? undefined : ""}>
          <SunIcon className="h-5 w-5" />
        </span>
        <span className={cn("theme-icon absolute inset-0", used && "is-live")} data-off={theme === "light" ? undefined : ""}>
          <MoonIcon className="h-5 w-5" />
        </span>
      </span>
    </button>
  );
}
