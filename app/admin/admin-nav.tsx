"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui/cn";

const ITEMS = [
  { href: "/admin", label: "Dashboard", exact: true },
  { href: "/admin/learners", label: "Learners", exact: false },
  { href: "/admin/cohorts", label: "Cohorts", exact: false },
  { href: "/admin/disputes", label: "Disputes", exact: false },
  { href: "/admin/moderation", label: "Moderation", exact: false },
  { href: "/admin/feedback", label: "Feedback", exact: false },
  { href: "/admin/admins", label: "Admins", exact: false },
];

export function AdminNav() {
  const pathname = usePathname() || "/admin";
  return (
    <nav
      className="flex gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      aria-label="Admin sections"
    >
      {ITEMS.map((it) => {
        const active = it.exact ? pathname === it.href : pathname.startsWith(it.href);
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-semibold transition-colors",
              active
                ? "border-[#4da8f7] text-sidebar-fg-active"
                : "border-transparent text-sidebar-fg hover:text-sidebar-fg-active",
            )}
          >
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
