import { HomeIcon, RequestsIcon, BrowseIcon, MocksIcon, SettingsIcon } from "./icons";

// The five primary destinations (≤5 per bottom-nav guidance). `badge` marks the
// item that shows the actionable count. `match` lists path prefixes that should
// highlight this item as active.
export type NavItem = {
  href: string;
  label: string;
  Icon: (p: { className?: string }) => React.ReactElement;
  badge?: "mocks";
  match: string[];
};

export const NAV_ITEMS: NavItem[] = [
  { href: "/home", label: "Home", Icon: HomeIcon, match: ["/home"] },
  { href: "/requests", label: "My Requests", Icon: RequestsIcon, match: ["/requests", "/request"] },
  { href: "/browse", label: "Browse", Icon: BrowseIcon, match: ["/browse", "/board"] },
  {
    href: "/mocks",
    label: "My Mocks",
    Icon: MocksIcon,
    badge: "mocks",
    match: ["/mocks", "/sessions", "/invitations"],
  },
  { href: "/settings", label: "Settings", Icon: SettingsIcon, match: ["/settings"] },
];

// Paths where the app shell (sidebar / bottom bar) should NOT appear — the
// public landing page, auth callbacks, the focused consent/onboarding flows, and
// the admin area (which has its own chrome and is never part of learner nav).
const BARE_PREFIXES = ["/auth", "/consent", "/onboarding", "/admin", "/join"];

export function showShell(pathname: string): boolean {
  if (pathname === "/") return false;
  return !BARE_PREFIXES.some((p) => pathname === p || pathname.startsWith(p + "/"));
}

export function isActive(item: NavItem, pathname: string): boolean {
  return item.match.some((m) => pathname === m || pathname.startsWith(m + "/"));
}
