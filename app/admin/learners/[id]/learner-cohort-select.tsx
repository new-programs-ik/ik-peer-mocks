"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { moveLearnerCohort } from "../../cohort-actions";

export function LearnerCohortSelect({
  learnerId,
  current,
  options,
}: {
  learnerId: string;
  current: string | null;
  options: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [value, setValue] = useState(current ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    const r = await moveLearnerCohort(learnerId, value || null);
    setBusy(false);
    setMsg({ kind: r.ok ? "ok" : "err", text: r.message });
    if (r.ok) router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Cohort"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="h-9 rounded-md border border-border-strong bg-surface px-2 text-sm text-foreground outline-none focus:border-ring"
      >
        <option value="">No cohort</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      <Button variant="secondary" size="sm" disabled={busy || value === (current ?? "")} onClick={save}>
        {busy ? "Saving…" : "Save"}
      </Button>
      {msg && <span className={msg.kind === "ok" ? "text-xs text-muted" : "text-xs text-danger"}>{msg.text}</span>}
    </div>
  );
}
