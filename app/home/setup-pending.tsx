"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/ui/page";

// Brief, friendly "we're setting things up" state shown while/if account setup
// hasn't completed — NEVER the scary error. Auto-retries once (so a transient
// first-load moment self-heals without a manual refresh); after that it offers a
// manual retry.
export function SetupPending() {
  const router = useRouter();
  const [retried, setRetried] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      setRetried(true);
      router.refresh();
    }, 1500);
    return () => clearTimeout(t);
  }, [router]);

  return (
    <PageContainer>
      <Card className="mt-10 text-center">
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-border-strong border-t-primary" />
        <h1 className="mt-4 font-display text-xl font-semibold text-foreground">Setting up your profile…</h1>
        <p className="mt-2 text-sm text-muted">
          This only takes a moment. {retried ? "Still working — you can retry below." : "Hang tight."}
        </p>
        {retried && (
          <div className="mt-5 flex justify-center">
            <Button variant="secondary" size="sm" onClick={() => router.refresh()}>
              Try again
            </Button>
          </div>
        )}
      </Card>
    </PageContainer>
  );
}
