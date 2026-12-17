import Link from "next/link";
import { requireAdmin } from "@/lib/admin/guard";
import { AdminNav } from "./admin-nav";
import { Wordmark } from "@/components/nav/app-shell";
import { ThemeToggle } from "@/components/nav/theme-toggle";
import { ShowMeAround } from "@/components/tour/show-me-around";

export const metadata = { title: "Admin — IK Peer Mocks" };

// Gates EVERY admin route: requireAdmin() 404s any non-admin (or signed-out)
// caller before any admin UI or data is produced. The admin area has its own
// chrome and is excluded from the learner shell (nav-config BARE_PREFIXES).
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireAdmin();

  return (
    <div className="min-h-dvh bg-background">
      <header className="bg-sidebar">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
          <div className="flex items-center gap-3">
            <Link href="/admin" aria-label="Admin dashboard">
              <Wordmark />
            </Link>
            <span className="rounded-sm bg-white/10 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white">
              Admin
            </span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-sidebar-fg sm:inline">{ctx.email}</span>
            <ShowMeAround variant="icon" />
            <ThemeToggle />
            <Link
              href="/home"
              className="font-medium text-sidebar-fg transition-colors hover:text-sidebar-fg-active"
            >
              Exit to app
            </Link>
          </div>
        </div>
        <div className="mx-auto max-w-6xl px-5">
          <AdminNav />
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 py-8">{children}</main>
    </div>
  );
}
