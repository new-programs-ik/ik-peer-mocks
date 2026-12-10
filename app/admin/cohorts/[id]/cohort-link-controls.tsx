"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { setCohortLink } from "../../cohort-actions";

export function CohortLinkControls({ cohortId, link, active }: { cohortId: string; link: string; active: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function run(action: "off" | "on" | "new") {
    if (action === "new" && !confirm("Make a new link? The current link (and everyone's personal links) will stop working.")) return;
    setBusy(true);
    setMsg(null);
    const r = await setCohortLink(cohortId, action);
    setBusy(false);
    setMsg({ kind: r.ok ? "ok" : "err", text: r.message });
    if (r.ok) router.refresh();
  }

  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-sm bg-surface-muted px-2 py-1.5 text-xs text-muted">{link}</code>
        <Button variant="secondary" size="sm" onClick={copy}>
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
      <p className="text-xs text-subtle">
        {active ? "On — anyone with the link can join." : "Off — the link shows “not active”."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => run(active ? "off" : "on")}>
          {active ? "Turn link off" : "Turn link on"}
        </Button>
        <Button variant="subtle" size="sm" disabled={busy} onClick={() => run("new")}>
          Make a new link
        </Button>
      </div>
      {msg && <p className={msg.kind === "ok" ? "text-xs text-muted" : "text-xs text-danger"}>{msg.text}</p>}
    </div>
  );
}
