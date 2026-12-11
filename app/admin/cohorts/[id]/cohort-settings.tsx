"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { RequiredMark } from "@/components/ui/field";
import { deleteCohort, renameCohort } from "../../cohort-actions";

const FIELD =
  "mt-1 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-ring";

// Admin: rename a cohort, or delete it (type the exact name to confirm).
export function CohortSettings({ cohortId, name, members }: { cohortId: string; name: string; members: number }) {
  const router = useRouter();
  const [newName, setNewName] = useState(name);
  const [confirmName, setConfirmName] = useState("");
  const [showDelete, setShowDelete] = useState(false);
  const [busy, setBusy] = useState<"rename" | "delete" | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function rename(e: React.FormEvent) {
    e.preventDefault();
    setBusy("rename");
    setMsg(null);
    const r = await renameCohort(cohortId, newName);
    setBusy(null);
    setMsg({ kind: r.ok ? "ok" : "err", text: r.message });
    if (r.ok) router.refresh();
  }

  async function remove() {
    setBusy("delete");
    setMsg(null);
    const r = await deleteCohort(cohortId, confirmName);
    setBusy(null);
    if (r.ok) {
      // This page no longer exists: just go to the list. (Refreshing here as
      // well re-requests the deleted page and cancels the navigation.)
      router.push("/admin/cohorts");
    } else {
      setMsg({ kind: "err", text: r.message });
    }
  }

  const trimmed = newName.trim();

  return (
    <div className="mt-3 space-y-5">
      <form onSubmit={rename} className="flex flex-wrap items-end gap-2">
        <div className="min-w-56 flex-1">
          <label htmlFor="cohort-rename" className="text-sm font-semibold text-foreground">
            Cohort name
            <RequiredMark />
          </label>
          <input
            id="cohort-rename"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            maxLength={80}
            required
            aria-required
            className={FIELD}
          />
        </div>
        <Button
          type="submit"
          variant="secondary"
          size="sm"
          disabled={busy !== null || !trimmed || trimmed === name}
        >
          {busy === "rename" ? "Saving…" : "Rename"}
        </Button>
      </form>
      <p className="-mt-3 text-xs text-subtle">Renaming keeps the same join link.</p>

      <div className="border-t border-border pt-4">
        {!showDelete ? (
          <button
            type="button"
            onClick={() => setShowDelete(true)}
            className="text-sm font-medium text-danger transition-opacity hover:opacity-80"
          >
            Delete cohort…
          </button>
        ) : (
          <div className="rounded-md border border-danger/30 bg-danger/5 p-4">
            <p className="text-sm font-semibold text-foreground">Delete {name}?</p>
            <p className="mt-1 text-xs text-muted">
              {members === 0
                ? "It has no members."
                : members === 1
                  ? "Its 1 member stays in IK Peer Mocks but leaves the cohort."
                  : `Its ${members} members stay in IK Peer Mocks but leave the cohort.`}{" "}
              The join link stops working and its emailed-invite log is removed. This can&apos;t be undone.
            </p>
            <label htmlFor="cohort-delete-confirm" className="mt-3 block text-xs font-medium text-subtle">
              Type <strong className="text-foreground">{name}</strong> to confirm
              <RequiredMark />
            </label>
            <input
              id="cohort-delete-confirm"
              value={confirmName}
              onChange={(e) => setConfirmName(e.target.value)}
              aria-required
              className={FIELD}
            />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={remove}
                disabled={busy !== null || confirmName.trim() !== name}
                className="rounded-md bg-danger px-3 py-1.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
              >
                {busy === "delete" ? "Deleting…" : "Delete cohort"}
              </button>
              <Button
                variant="subtle"
                size="sm"
                disabled={busy !== null}
                onClick={() => {
                  setShowDelete(false);
                  setConfirmName("");
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        )}
      </div>

      {msg && <p className={msg.kind === "ok" ? "text-xs text-muted" : "text-xs text-danger"}>{msg.text}</p>}
    </div>
  );
}
