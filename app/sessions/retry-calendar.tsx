"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { InlineMessage } from "@/components/ui/inline-message";
import { tryAction, CONNECTION_MESSAGE } from "@/lib/safe-action";
import { retryCalendar } from "./actions";

export function RetryCalendar({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "error" | "info"; text: string } | null>(null);
  async function onRetry() {
    setBusy(true);
    setNote(null);
    const res = await tryAction(() => retryCalendar(sessionId));
    setBusy(false);
    if (!res) {
      setNote({ tone: "error", text: CONNECTION_MESSAGE });
      return;
    }
    if (!res.ok) {
      setNote({ tone: "error", text: "This mock isn't scheduled any more, so there's no invite to create." });
    } else if (!res.ready) {
      // Google hasn't produced the invite yet; say so instead of showing nothing.
      setNote({ tone: "info", text: "Still not ready. Try again in a few minutes." });
    }
    router.refresh();
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="secondary" size="sm" onClick={onRetry} disabled={busy}>
        {busy ? "Creating…" : "Create calendar invite"}
      </Button>
      <InlineMessage tone={note?.tone}>{note?.text}</InlineMessage>
    </div>
  );
}
