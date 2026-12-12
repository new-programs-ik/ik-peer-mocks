"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button, buttonClasses } from "@/components/ui/button";
import { PageContainer } from "@/components/ui/page";
import { ensureTheme } from "@/lib/theme";
import { SUPPORT_EMAIL, SUPPORT_MAILTO } from "@/lib/support";

// Shown when a page fails to load or render, in place of the framework's own
// technical screen. Says what happened in plain words and offers two ways
// forward. The error's text is never shown (it can be technical); only its
// reference code, which matches the server log.
export default function ErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    ensureTheme(); // keep the learner's light or dark theme on this page too
    console.error("[page error]", error);
  }, [error]);

  return (
    <PageContainer>
      <div className="mt-6 rounded-md border border-border bg-surface px-6 py-12 text-center">
        <h1 className="font-display text-2xl font-semibold text-foreground">Something went wrong</h1>
        <p className="mx-auto mt-2 max-w-sm text-sm text-muted">
          We couldn&apos;t load this page. Nothing you saved has been lost. Try again, and if it keeps
          happening, come back in a few minutes.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button onClick={() => retry()}>Try again</Button>
          <Link href="/home" className={buttonClasses("secondary")}>
            Go to Home
          </Link>
        </div>
        <p className="mx-auto mt-6 max-w-sm text-xs text-subtle">
          Still stuck? Email{" "}
          <a href={SUPPORT_MAILTO} className="font-medium text-primary hover:underline">
            {SUPPORT_EMAIL}
          </a>
          {error?.digest ? " and include the reference below." : "."}
        </p>
        {error?.digest && <p className="mt-2 text-xs text-subtle">Reference: {error.digest}</p>}
      </div>
    </PageContainer>
  );
}
