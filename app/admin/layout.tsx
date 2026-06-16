import Link from "next/link";
import { requireAdmin } from "@/lib/admin/guard";
import { AdminNav } from "./admin-nav";

export const metadata = { title: "Admin — IK Peer Mocks" };

// Gates EVERY admin route: requireAdmin() 404s any non-admin (or signed-out)
// caller before any admin UI or data is produced. The admin area has its own
// chrome and is excluded from the learner shell (nav-config BARE_PREFIXES).
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireAdmin();

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-2 font-semibold text-foreground">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-foreground text-background text-sm">
                IK
              </span>
              Admin
            </span>
            <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning">
              Read-only monitoring
            </span>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-subtle sm:inline">{ctx.email}</span>
            <Link href="/home" className="text-muted transition-colors hover:text-foreground">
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
