"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { setPilotPartner } from "../../actions";

// Admin: mark / unmark this learner as an IK pilot partner (0029).
export function PilotPartnerToggle({ learnerId, on }: { learnerId: string; on: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function toggle() {
    setBusy(true);
    setMsg(null);
    const res = await setPilotPartner(learnerId, !on);
    setBusy(false);
    setMsg({ kind: res.ok ? "ok" : "err", text: res.message });
    if (res.ok) router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant={on ? "secondary" : "primary"} size="sm" disabled={busy} onClick={toggle}>
        {busy ? "Saving…" : on ? "Remove pilot partner" : "Make pilot partner"}
      </Button>
      {msg && <span className={msg.kind === "ok" ? "text-xs text-muted" : "text-xs text-danger"}>{msg.text}</span>}
    </div>
  );
}
