"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { resolveDispute } from "../actions";
import { RequiredMark } from "@/components/ui/field";

type Party = { id: string; name: string | null };

export function DisputeResolver({
  sessionId,
  requester,
  partner,
}: {
  sessionId: string;
  requester: Party;
  partner: Party;
}) {
  const router = useRouter();
  // null = picker; otherwise the chosen decision is being confirmed.
  const [choice, setChoice] = useState<
    { kind: "no_show"; who: Party } | { kind: "no_fault" } | null
  >(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function submit() {
    if (!choice) return;
    setBusy(true);
    setMsg(null);
    const res = await resolveDispute(
      sessionId,
      choice.kind,
      choice.kind === "no_show" ? choice.who.id : null,
      reason,
    );
    setBusy(false);
    if (res.ok) router.refresh();
    else setMsg(res.message);
  }

  if (choice) {
    const label =
      choice.kind === "no_show"
        ? `Assign no-show to ${choice.who.name ?? "this participant"}`
        : "Confirm no-fault (no penalty)";
    return (
      <div className="rounded-md bg-surface-muted p-3">
        <p className="text-sm font-medium text-foreground">{label}</p>
        <p className="mt-1 text-xs text-muted">
          {choice.kind === "no_show"
            ? "Marks them the no-show and recomputes both learners' reliability (this applies the penalty)."
            : "Clears the dispute with no penalty and recomputes both learners' reliability."}
        </p>
        <label className="mt-2 block text-xs font-medium text-subtle">
          Reason<RequiredMark />
        </label>
        <textarea
          rows={2}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-required
          className="mt-1 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-ring"
        />
        <div className="mt-3 flex items-center gap-3">
          <Button variant="primary" size="sm" disabled={busy || !reason.trim()} onClick={submit}>
            {busy ? "Working…" : "Confirm"}
          </Button>
          <Button variant="subtle" size="sm" disabled={busy} onClick={() => { setChoice(null); setMsg(null); }}>
            Back
          </Button>
        </div>
        {msg && <p className="mt-2 text-sm text-danger">{msg}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="secondary" size="sm" onClick={() => setChoice({ kind: "no_show", who: requester })}>
        No-show: {requester.name ?? "requester"}
      </Button>
      <Button variant="secondary" size="sm" onClick={() => setChoice({ kind: "no_show", who: partner })}>
        No-show: {partner.name ?? "partner"}
      </Button>
      <Button variant="secondary" size="sm" onClick={() => setChoice({ kind: "no_fault" })}>
        No-fault
      </Button>
    </div>
  );
}
