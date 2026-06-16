"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/components/ui/cn";
import { SignOutIcon, AdminIcon } from "./icons";
import { NAV_ITEMS, showShell, isActive, type NavItem } from "./nav-config";
import type { NavCounts } from "@/lib/nav-counts";

type ShellProps = {
  authed: boolean;
  userName: string | null;
  userEmail: string | null;
  counts: NavCounts;
  isAdmin: boolean;
  children: React.ReactNode;
};

// Small, subtle "Admin" badge for the nav user area (admins only).
function AdminBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full bg-foreground/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-foreground",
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
        "inline-flex min-w-[18px] items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold leading-[18px] text-on-primary",
        className,
      )}
      aria-label={`${n} need your attention`}
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}

function Wordmark() {
  return (
    <span className="flex items-center gap-2 font-semibold text-foreground">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-on-primary text-sm">
        IK
      </span>
      <span className="text-[15px]">Peer Mocks</span>
    </span>
  );
}

function SignOutButton({ compact = false }: { compact?: boolean }) {
  return (
    <form action="/auth/signout" method="post">
      <button
        type="submit"
        className={cn(
          "inline-flex items-center gap-2 rounded-lg text-sm text-muted transition-colors hover:bg-surface-muted hover:text-foreground",
          compact ? "h-10 w-10 justify-center" : "w-full px-3 py-2",
        )}
        aria-label="Sign out"
      >
        <SignOutIcon className="h-5 w-5" />
        {!compact && <span>Sign out</span>}
      </button>
    </form>
  );
}

export function AppShell({ authed, userName, userEmail, counts, isAdmin, children }: ShellProps) {
  const pathname = usePathname() || "/";
  const adminActive = pathname === "/admin" || pathname.startsWith("/admin/");

  // Public / focused pages render bare (landing, auth, consent, onboarding).
  if (!authed || !showShell(pathname)) return <>{children}</>;

  return (
    <div className="min-h-dvh">
      {/* ---- Desktop: persistent left sidebar ---- */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-surface md:flex">
        <div className="px-5 py-5">
          <Link href="/home" aria-label="IK Peer Mocks home">
            <Wordmark />
          </Link>
        </div>
        <nav className="flex-1 space-y-1 px-3" aria-label="Primary">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item, pathname);
            const n = badgeFor(item, counts);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "bg-primary/10 text-primary"
                    : "text-muted hover:bg-surface-muted hover:text-foreground",
                )}
              >
                <item.Icon className="h-5 w-5 shrink-0" />
                <span className="flex-1">{item.label}</span>
                <CountBadge n={n} />
              </Link>
            );
          })}

          {/* Admin entry point — admins only (server-resolved; no access here). */}
          {isAdmin && (
            <div className="mt-2 border-t border-border pt-2">
              <Link
                href="/admin"
                aria-current={adminActive ? "page" : undefined}
                className={cn(
                  "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  adminActive
                    ? "bg-primary/10 text-primary"
                    : "text-muted hover:bg-surface-muted hover:text-foreground",
                )}
              >
                <AdminIcon className="h-5 w-5 shrink-0" />
                <span className="flex-1">Admin</span>
              </Link>
            </div>
          )}
        </nav>
        <div className="border-t border-border p-3">
          <div className="flex items-center gap-3 px-2 py-2">
            <Avatar name={userName || userEmail || "?"} size="sm" />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="truncate text-sm font-medium text-foreground">{userName || "You"}</p>
                {isAdmin && <AdminBadge />}
              </div>
              {userEmail && <p className="truncate text-xs text-subtle">{userEmail}</p>}
            </div>
          </div>
          <div className="mt-1">
            <SignOutButton />
          </div>
        </div>
      </aside>

      {/* ---- Mobile: top bar (wordmark + admin entry + sign out) ---- */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-surface px-4 md:hidden">
        <Link href="/home" aria-label="IK Peer Mocks home">
          <Wordmark />
        </Link>
        <div className="flex items-center gap-2">
          {isAdmin && (
            <Link
              href="/admin"
              aria-current={adminActive ? "page" : undefined}
              aria-label="Admin"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors",
                adminActive ? "text-primary" : "text-muted hover:bg-surface-muted hover:text-foreground",
              )}
            >
              <AdminIcon className="h-5 w-5" />
              <AdminBadge />
            </Link>
          )}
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
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
                active ? "text-primary" : "text-muted",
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
    </div>
  );
}
