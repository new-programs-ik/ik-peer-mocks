"use client";

import { useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/components/ui/cn";
import { SignOutIcon, AdminIcon, HelpIcon, CompassIcon } from "./icons";
import { NAV_ITEMS, showShell, isActive, type NavItem } from "./nav-config";
import { ThemeToggle } from "./theme-toggle";
import type { NavCounts } from "@/lib/nav-counts";
import { TourHost, type TourHandle } from "@/components/tour/tour-host";
import { tourFor } from "@/lib/tours";
import { readableName } from "@/lib/display-name";

type ShellProps = {
  authed: boolean;
  userName: string | null;
  userEmail: string | null;
  // A piece of the learner id: whose page tours have been seen on this device.
  who: string;
  counts: NavCounts;
  isAdmin: boolean;
  children: React.ReactNode;
};

// Small "Admin" badge for the nav user area (admins only). Sits on the navy bar.
function AdminBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-sm bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white",
        className,
      )}
    >
      Admin
    </span>
  );
}

function badgeFor(item: NavItem, counts: NavCounts): number {
  return item.badge === "mocks" ? counts.mocks : 0;
}

function CountBadge({ n, className }: { n: number; className?: string }) {
  if (n <= 0) return null;
  return (
    <span
      className={cn(
        "num inline-flex min-w-[20px] items-center justify-center rounded-sm bg-hero px-1.5 text-[12px] font-semibold leading-[20px] text-on-hero",
        className,
      )}
      aria-label={`${n} need your attention`}
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}

// "{ik} peer mocks" — the braces are the only place IK's brace motif appears.
export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-display text-[17px] font-semibold tracking-tight text-white", className)}>
      <span className="text-[#4da8f7]">{"{ik}"}</span> peer mocks
    </span>
  );
}

function SignOutButton({ compact = false }: { compact?: boolean }) {
  return (
    <form action="/auth/signout" method="post">
      <button
        type="submit"
        className={cn(
          "inline-flex items-center gap-2 rounded-md text-sm text-sidebar-fg transition-colors hover:bg-sidebar-hover hover:text-sidebar-fg-active",
          compact ? "h-9 w-9 justify-center" : "h-9 px-2.5",
        )}
        aria-label="Sign out"
        title="Sign out"
      >
        <SignOutIcon className="h-5 w-5" />
        {!compact && <span>Sign out</span>}
      </button>
    </form>
  );
}

function SidebarLink({
  href,
  active,
  tour,
  children,
}: {
  href: string;
  active: boolean;
  // The mark a page tour points at (lib/tours.ts).
  tour?: string;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      data-tour={tour}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
        active
          ? "bg-sidebar-hover text-sidebar-fg-active before:absolute before:inset-y-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-[#4da8f7]"
          : "text-sidebar-fg hover:bg-sidebar-hover hover:text-sidebar-fg-active",
      )}
    >
      {children}
    </Link>
  );
}

export function AppShell({ authed, userName, userEmail, who, counts, isAdmin, children }: ShellProps) {
  const pathname = usePathname() || "/";
  // The page's tour, if it has one. "Show me around" starts it.
  const tour = useRef<TourHandle>(null);
  const hasTour = tourFor(pathname) !== null;
  const adminActive = pathname === "/admin" || pathname.startsWith("/admin/");
  const helpActive = pathname === "/help";

  // Public / focused pages render bare (landing, auth, consent, onboarding).
  if (!authed || !showShell(pathname)) return <>{children}</>;

  return (
    <div className="min-h-dvh">
      {/* ---- Desktop: persistent navy sidebar (scrolls when the window is too
          short for it, so Sign out is always reachable) ---- */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col overflow-y-auto bg-sidebar md:flex">
        <div className="px-5 pb-6 pt-6">
          <Link href="/home" aria-label="IK Peer Mocks home">
            <Wordmark />
          </Link>
        </div>
        <nav className="flex-1 space-y-0.5 px-3" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item, pathname);
            const n = badgeFor(item, counts);
            return (
              <SidebarLink key={item.href} href={item.href} active={active} tour={`nav-${item.href.slice(1)}`}>
                <item.Icon className="h-5 w-5 shrink-0" />
                <span className="flex-1">{item.label}</span>
                <CountBadge n={n} />
              </SidebarLink>
            );
          })}

          {/* Help for everyone; Admin entry point for admins only (server-resolved). */}
          <div className="mt-3 space-y-0.5 border-t border-sidebar-border pt-3">
            <SidebarLink href="/help" active={helpActive}>
              <HelpIcon className="h-5 w-5 shrink-0" />
              <span className="flex-1">Help</span>
            </SidebarLink>
            {hasTour && (
              <button
                type="button"
                data-tour="around"
                onClick={() => tour.current?.start()}
                className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm font-medium text-sidebar-fg transition-colors hover:bg-sidebar-hover hover:text-sidebar-fg-active"
              >
                <CompassIcon className="h-5 w-5 shrink-0" />
                <span className="flex-1">Show me around</span>
              </button>
            )}
            {isAdmin && (
              <SidebarLink href="/admin" active={adminActive}>
                <AdminIcon className="h-5 w-5 shrink-0" />
                <span className="flex-1">Admin</span>
              </SidebarLink>
            )}
          </div>
        </nav>
        <div className="border-t border-sidebar-border p-3">
          <div className="flex items-center gap-3 px-2 py-2">
            <Avatar name={userName || userEmail || "?"} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-sm font-medium text-sidebar-fg-active">{userName || "You"}</p>
                {isAdmin && <AdminBadge />}
              </div>
              {userEmail && <p className="truncate text-xs text-sidebar-fg">{userEmail}</p>}
            </div>
          </div>
          <div className="mt-1 flex items-center justify-between">
            <SignOutButton />
            <ThemeToggle />
          </div>
        </div>
      </aside>

      {/* ---- Mobile: navy top bar (wordmark + admin + theme + sign out) ---- */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-sidebar px-4 md:hidden">
        <Link href="/home" aria-label="IK Peer Mocks home">
          <Wordmark className="text-[16px]" />
        </Link>
        <div className="flex items-center gap-1">
          {isAdmin && (
            <Link
              href="/admin"
              aria-current={adminActive ? "page" : undefined}
              aria-label="Admin"
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-sm font-medium transition-colors",
                adminActive ? "text-sidebar-fg-active" : "text-sidebar-fg hover:bg-sidebar-hover hover:text-sidebar-fg-active",
              )}
            >
              <AdminIcon className="h-5 w-5" />
              {/* The word makes room for the other buttons on a small phone. */}
              <AdminBadge className="max-[430px]:hidden" />
            </Link>
          )}
          {hasTour && (
            <button
              type="button"
              data-tour="around"
              onClick={() => tour.current?.start()}
              aria-label="Show me around"
              title="Show me around"
              className="inline-flex h-9 w-9 items-center justify-center rounded-md text-sidebar-fg transition-colors hover:bg-sidebar-hover hover:text-sidebar-fg-active"
            >
              <CompassIcon className="h-5 w-5" />
            </button>
          )}
          <Link
            href="/help"
            aria-label="Help"
            title="Help"
            aria-current={helpActive ? "page" : undefined}
            className={cn(
              "inline-flex h-9 w-9 items-center justify-center rounded-md transition-colors",
              helpActive ? "text-sidebar-fg-active" : "text-sidebar-fg hover:bg-sidebar-hover hover:text-sidebar-fg-active",
            )}
          >
            <HelpIcon className="h-5 w-5" />
          </Link>
          <ThemeToggle />
          <SignOutButton compact />
        </div>
      </header>

      {/* ---- Content ---- */}
      <div className="md:pl-60">
        <div className="pb-20 md:pb-0">{children}</div>
      </div>

      {/* ---- Mobile: bottom tab bar ---- */}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
        aria-label="Primary"
      >
        {NAV_ITEMS.map((item) => {
          const active = isActive(item, pathname);
          const n = badgeFor(item, counts);
          return (
            <Link
              key={item.href}
              href={item.href}
              data-tour={`nav-${item.href.slice(1)}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                active
                  ? "text-primary before:absolute before:inset-x-5 before:top-0 before:h-[2px] before:bg-primary"
                  : "text-muted",
              )}
            >
              <span className="relative">
                <item.Icon className="h-6 w-6" />
                {n > 0 && <CountBadge n={n} className="absolute -right-3 -top-2 scale-90" />}
              </span>
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* The page tours. Here, outside the page, so a page's own entrance
          animation can't move them. The key starts it over on every page: a
          tour left half-way does not wait there for the way back. */}
      <TourHost
        key={pathname}
        ref={tour}
        pathname={pathname}
        firstName={readableName(userName)?.split(/\s+/)[0] ?? null}
        who={who}
      />
    </div>
  );
}
