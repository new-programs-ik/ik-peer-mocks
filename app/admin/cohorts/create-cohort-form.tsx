"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { RequiredMark } from "@/components/ui/field";
import { createCohort } from "../cohort-actions";

export function CreateCohortForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const r = await createCohort(name);
    setBusy(false);
    setMsg({ kind: r.ok ? "ok" : "err", text: r.message });
    if (r.ok && r.id) router.push(`/admin/cohorts/${r.id}`);
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2 rounded-md border border-border bg-surface p-4">
      <div className="min-w-56 flex-1">
        <label htmlFor="cohort-name" className="text-sm font-semibold text-foreground">
          New cohort name
          <RequiredMark />
        </label>
        <input
          id="cohort-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          required
          aria-required
          placeholder="e.g. Alumni pilot · Jan 2027"
          className="mt-1 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-ring"
        />
      </div>
      <Button type="submit" variant="primary" size="sm" disabled={busy || !name.trim()}>
        {busy ? "Creating…" : "Create cohort"}
      </Button>
      {msg && <p className={msg.kind === "ok" ? "w-full text-xs text-muted" : "w-full text-xs text-danger"}>{msg.text}</p>}
    </form>
  );
}
