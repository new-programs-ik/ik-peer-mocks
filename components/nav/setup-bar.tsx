import { Wordmark } from "./app-shell";
import { ThemeToggle } from "./theme-toggle";
import { ShowMeAround } from "@/components/tour/show-me-around";

// The top strip on screens that have no sidebar (profile setup, the rules
// screen): which account is signed in, and a way out. Without it the only exit
// from those screens was finishing them.
export function SetupBar({ email }: { email?: string | null }) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 bg-sidebar px-4 sm:px-8">
      <Wordmark />
      <div className="flex min-w-0 items-center gap-2">
        {email && (
          <span className="hidden min-w-0 truncate text-xs text-sidebar-fg sm:inline" title={email}>
            {email}
          </span>
        )}
        <ShowMeAround variant="icon" />
        <ThemeToggle />
        <form action="/auth/signout" method="post">
          <button
            type="submit"
            className="inline-flex h-9 items-center rounded-md px-2.5 text-sm font-medium text-sidebar-fg transition-colors hover:bg-sidebar-hover hover:text-sidebar-fg-active"
          >
            Sign out
          </button>
        </form>
      </div>
    </header>
  );
}
