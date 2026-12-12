"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { setTestAccount } from "../../actions";

// Admin: mark / unmark this learner as a staff or test account (0034). Test
// accounts only ever see, and are seen by, other test accounts.
export function TestAccountToggle({ learnerId, on }: { learnerId: string; on: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function toggle() {
    setBusy(true);
    setMsg(null);
    const res = await setTestAccount(learnerId, !on);
    setBusy(false);
    setMsg({ kind: res.ok ? "ok" : "err", text: res.message });
    if (res.ok) router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="secondary" size="sm" disabled={busy} onClick={toggle}>
        {busy ? "Saving…" : on ? "Make ordinary account" : "Make test account"}
      </Button>
      {msg && <span className={msg.kind === "ok" ? "text-xs text-muted" : "text-xs text-danger"}>{msg.text}</span>}
    </div>
  );
}
