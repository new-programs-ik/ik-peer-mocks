import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { PageContainer } from "@/components/ui/page";

// Shown for any address the app doesn't have (an old or mistyped link), in
// place of the framework's bare 404. Kept light: it is sent along with every
// route.
export default function NotFound() {
  return (
    <PageContainer>
      <div className="mt-6 rounded-md border border-border bg-surface px-6 py-12 text-center">
        <h1 className="font-display text-2xl font-semibold text-foreground">We can&apos;t find that page</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
          The link may be old or mistyped. Your requests and mocks are where you left them.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link href="/home" className={buttonClasses("primary")}>
            Go to Home
          </Link>
          <Link href="/help" className={buttonClasses("secondary")}>
            Open Help
          </Link>
        </div>
      </div>
    </PageContainer>
  );
}
