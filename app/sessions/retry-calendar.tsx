"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { retryCalendar } from "./actions";

export function RetryCalendar({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function onRetry() {
    setBusy(true);
    await retryCalendar(sessionId);
    setBusy(false);
    router.refresh();
  }
  return (
    <Button variant="secondary" size="sm" onClick={onRetry} disabled={busy}>
      {busy ? "Creating…" : "Create calendar invite"}
    </Button>
  );
}
