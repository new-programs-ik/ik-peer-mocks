"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonClasses } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { LIST_OFF_COOKIE, LIST_OFF_MAX_AGE, type FirstMock } from "@/lib/first-mock";
import { SendFeedbackButton } from "@/components/feedback/send-feedback-button";

// "Your first mock": the checklist that walks a new person from their profile to
// their first scorecard. The steps are worked out on the server from what they
// have really done (lib/first-mock.ts), so nothing here is ticked by hand.
// "Hide" puts it away on this device: a cookie, so the server leaves it out of
// the page next time instead of showing it for a moment.
export function FirstMockList({ list, who }: { list: FirstMock; who: string }) {
  const router = useRouter();

  function putAway() {
    document.cookie = `${LIST_OFF_COOKIE}=${who}; path=/; max-age=${LIST_OFF_MAX_AGE}; samesite=lax`;
    router.refresh();
  }

  if (list.finished) {
    return (
      <section className="flex flex-wrap items-center gap-4 rounded-md border border-success/30 bg-success-soft p-5">
        <svg viewBox="0 0 52 52" className="booked-tick h-12 w-12 shrink-0" aria-hidden="true">
          <circle cx="26" cy="26" r="23" />
          <path d="M15 27l8 8 15-17" />
        </svg>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-semibold tracking-tight text-foreground">
            That&apos;s your first mock done
          </h2>
          <p className="mt-0.5 text-sm text-muted">Your numbers start building from here.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <SendFeedbackButton variant="button">Tell us how it went</SendFeedbackButton>
          <Button type="button" variant="secondary" size="sm" onClick={putAway}>
            Got it
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section aria-labelledby="first-mock-h" data-tour="first-mock" className="rounded-md border border-border bg-surface p-5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="first-mock-h" className="font-display text-xl font-semibold tracking-tight text-foreground">
          Your first mock
        </h2>
        <p className="ml-auto text-xs font-medium text-subtle">
          {list.done} of {list.steps.length} done
        </p>
        <button type="button" onClick={putAway} className="text-sm font-semibold text-primary hover:underline">
          Hide<span className="sr-only"> this list</span>
        </button>
      </div>
      <div className="mt-3 h-[5px] overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-500"
          style={{ width: `${(list.done / list.steps.length) * 100}%` }}
        />
      </div>

      <ol className="mt-2 divide-y divide-border">
        {list.steps.map((s) => (
          <li key={s.key} aria-current={s.state === "now" ? "step" : undefined} className="flex gap-3 py-2.5">
            <span
              aria-hidden="true"
              className={cn(
                "mt-px grid h-6 w-6 shrink-0 place-content-center rounded-full border-2",
                s.state === "done" && "border-primary bg-primary text-on-primary",
                s.state === "now" && "border-primary ring-4 ring-primary-soft",
                s.state === "later" && "border-border-strong",
              )}
            >
              {s.state === "done" && (
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="h-3.5 w-3.5">
                  <path d="m3 8.5 3.2 3.2L13 5" />
                </svg>
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p
                className={cn(
                  "text-[15px] leading-[26px]",
                  s.state === "done" && "font-medium text-subtle",
                  s.state === "now" && "font-semibold text-foreground",
                  s.state === "later" && "font-medium text-muted",
                )}
              >
                {s.title}
                {s.state !== "later" && <span className="sr-only">{s.state === "done" ? " (done)" : " (next)"}</span>}
              </p>
              {s.body && <p className="text-sm text-muted">{s.body}</p>}
              {s.actions && (
                <div className="mb-1.5 mt-2.5 flex flex-wrap gap-2.5">
                  {s.actions.map((a) => (
                    <Link key={a.href} href={a.href} className={buttonClasses(a.main ? "primary" : "secondary", "sm")}>
                      {a.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
