// Light/dark theme. A saved choice lives in the `theme` cookie (so the server can
// render it with no flash); with no saved choice the device setting applies.
// The theme is applied as data-theme="light|dark" on <html> — see globals.css.

export type Theme = "light" | "dark";

export const THEME_COOKIE = "theme";
export const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // one year

export function parseTheme(value: string | null | undefined): Theme | null {
  return value === "light" || value === "dark" ? value : null;
}

// Inline script run before first paint (rendered in <head> by the root layout):
// saved choice wins; otherwise follow the device's prefers-color-scheme.
export const THEME_BOOT_SCRIPT = `(function(){try{var m=document.cookie.match(/(?:^|; )${THEME_COOKIE}=(light|dark)/);var t=m?m[1]:(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.setAttribute("data-theme",t);}catch(e){}})();`;

// The same rule as the boot script, callable from the browser. Used by the
// error page: when a page fails on the server, the document is rebuilt in the
// browser and the boot script does not run again, so without this the error
// page would always show in the light theme.
export function ensureTheme(): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (parseTheme(root.getAttribute("data-theme"))) return;
  const saved = document.cookie.match(new RegExp(`(?:^|; )${THEME_COOKIE}=(light|dark)`));
  const dark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  root.setAttribute("data-theme", saved ? saved[1] : dark ? "dark" : "light");
}
