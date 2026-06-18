"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  suspendUser,
  unsuspendUser,
  removeUserAnonymize,
  removeUserErase,
  adminCancelSession,
  type AdminMgmtResult,
} from "../../actions";
import { RequiredMark } from "@/components/ui/field";

const FIELD =
  "mt-1 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-ring";

export type ScheduledSession = { id: string; other: string | null; start_time: string };

function fmt(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  } catch {
    return iso;
  }
}

export function LearnerActions({
  learnerId,
  name,
  suspended,
  protectedTarget,
  isSelf,
  scheduledSessions,
}: {
  learnerId: string;
  name: string;
  suspended: boolean;
  protectedTarget: boolean;
  isSelf: boolean;
  scheduledSessions: ScheduledSession[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState<"suspend" | "anonymize" | "erase" | null>(null);
  const [reason, setReason] = useState("");
  const [confirmWord, setConfirmWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  function reset() {
    setOpen(null);
    setReason("");
    setConfirmWord("");
  }
  async function run(p: Promise<AdminMgmtResult>) {
    setBusy(true);
    setMsg(null);
    const res = await p;
    setBusy(false);
    setMsg({ kind: res.ok ? "ok" : "err", text: res.message });
    if (res.ok) {
      reset();
      router.refresh();
    }
  }

  if (protectedTarget) {
    return (
      <Note>The primary admin is protected — they can&apos;t be suspended or removed.</Note>
    );
  }
  if (isSelf) {
    return <Note>This is your own account — admin actions on yourself are disabled.</Note>;
  }

  return (
    <div className="space-y-4">
      {/* Suspend / Unsuspend */}
      <section className="rounded-xl border border-border bg-surface p-4">
        <h3 className="text-sm font-semibold text-foreground">Suspension</h3>
        {suspended ? (
          <div className="mt-2">
            <p className="text-sm text-muted">
              This learner is <span className="font-medium text-warning">suspended</span> — they can
              log in but can&apos;t take part. Reinstating restores normal participation.
            </p>
            <Button
              className="mt-3"
              variant="secondary"
              size="sm"
              disabled={busy}
              onClick={() => run(unsuspendUser(learnerId))}
            >
              Reinstate learner
            </Button>
          </div>
        ) : open === "suspend" ? (
          <div className="mt-2">
            <p className="text-sm text-muted">
              {name} will be blocked from all participating actions (they can still log in), and their
              upcoming scheduled sessions will be cancelled and partners notified.
            </p>
            <label className="mt-3 block text-xs font-medium text-subtle">
              Reason<RequiredMark />
            </label>
            <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} aria-required className={FIELD} />
            <div className="mt-3 flex items-center gap-3">
              <Button variant="primary" size="sm" disabled={busy || !reason.trim()} onClick={() => run(suspendUser(learnerId, reason))}>
                {busy ? "Working…" : "Suspend"}
              </Button>
              <Button variant="subtle" size="sm" disabled={busy} onClick={reset}>Cancel</Button>
            </div>
          </div>
        ) : (
          <Button className="mt-2" variant="secondary" size="sm" onClick={() => { setMsg(null); setOpen("suspend"); }}>
            Suspend learner
          </Button>
        )}
      </section>

      {/* Admin-cancel scheduled sessions */}
      {scheduledSessions.length > 0 && (
        <section className="rounded-xl border border-border bg-surface p-4">
          <h3 className="text-sm font-semibold text-foreground">Cancel a scheduled session</h3>
          <ul className="mt-2 space-y-2">
            {scheduledSessions.map((s) => (
              <SessionCancelRow key={s.id} session={s} busy={busy} onRun={run} />
            ))}
          </ul>
        </section>
      )}

      {/* Remove (two destructive options) */}
      <section className="rounded-xl border border-danger/40 p-4">
        <h3 className="text-sm font-semibold text-danger">Remove learner</h3>
        <p className="mt-1 text-sm text-muted">
          Both options cancel upcoming sessions, notify partners, and remove the learner from
          matching. This can&apos;t be undone.
        </p>

        {open === "anonymize" || open === "erase" ? (
          <div className="mt-3 rounded-lg bg-surface-muted p-3">
            <p className="text-sm font-medium text-foreground">
              {open === "anonymize" ? "Anonymise & leave" : "Full erase"}
            </p>
            <p className="mt-1 text-xs text-muted">
              {open === "anonymize"
                ? "Scrubs name/email/profile; keeps a blank “Former member” placeholder so partners’ past records stay intact."
                : "Everything above, plus deletes their profile/reliability and scrubs their requests; shared data is anonymised where a hard delete would break others."}
            </p>
            <label className="mt-3 block text-xs font-medium text-subtle">
              Reason<RequiredMark />
            </label>
            <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} aria-required className={FIELD} />
            <label className="mt-2 block text-xs font-medium text-subtle">
              Type <span className="font-semibold text-danger">REMOVE</span> to confirm
              <RequiredMark />
            </label>
            <input value={confirmWord} onChange={(e) => setConfirmWord(e.target.value)} aria-required className={FIELD} />
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                disabled={busy || !reason.trim() || confirmWord.trim().toUpperCase() !== "REMOVE"}
                onClick={() =>
                  run(open === "anonymize" ? removeUserAnonymize(learnerId, reason) : removeUserErase(learnerId, reason))
                }
                className="inline-flex h-9 items-center rounded-lg bg-danger px-3 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50"
              >
                {busy ? "Working…" : open === "anonymize" ? "Anonymise & leave" : "Full erase"}
              </button>
              <Button variant="subtle" size="sm" disabled={busy} onClick={reset}>Cancel</Button>
            </div>
          </div>
        ) : (
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" onClick={() => { setMsg(null); setOpen("anonymize"); }}>
              Anonymise &amp; leave
            </Button>
            <Button variant="secondary" size="sm" onClick={() => { setMsg(null); setOpen("erase"); }}>
              Full erase
            </Button>
          </div>
        )}
      </section>

      {msg && <p className={`text-sm ${msg.kind === "ok" ? "text-conf-high" : "text-danger"}`}>{msg.text}</p>}
    </div>
  );
}

function SessionCancelRow({
  session,
  busy,
  onRun,
}: {
  session: ScheduledSession;
  busy: boolean;
  onRun: (p: Promise<AdminMgmtResult>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <li className="rounded-lg border border-border px-3 py-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm text-foreground">
          with {session.other ?? "—"} · {fmt(session.start_time)}
        </span>
        {!open && (
          <button type="button" onClick={() => setOpen(true)} className="text-sm font-medium text-danger hover:opacity-80">
            Cancel
          </button>
        )}
      </div>
      {open && (
        <div className="mt-2">
          <textarea
            rows={2}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-required
            aria-label="Reason (required)"
            placeholder="Reason (required) — both participants are notified"
            className={FIELD}
          />
          <div className="mt-2 flex items-center gap-3">
            <Button
              variant="primary"
              size="sm"
              disabled={busy || !reason.trim()}
              onClick={() => onRun(adminCancelSession(session.id, reason))}
            >
              Cancel session
            </Button>
            <Button variant="subtle" size="sm" disabled={busy} onClick={() => setOpen(false)}>
              Back
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function Note({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-surface-muted p-4 text-sm text-muted">{children}</div>
  );
}
