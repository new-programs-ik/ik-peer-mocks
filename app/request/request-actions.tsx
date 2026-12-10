"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { closeRequest } from "./actions";

const CLOSE_ERRORS: Record<string, string> = {
  awaiting_reconfirmation:
    "Someone is still picking a new time on this request, so it can't be closed yet. Try again once they've chosen or declined.",
  not_open: "This request is already closed.",
};

// Edit + Delete (never booked) or Close (has had a booking — the database keeps
// those, so they can't be deleted) for the owner's open requests.
export function RequestActions({
  requestId,
  status,
  canDelete,
}: {
  requestId: string;
  status: string;
  canDelete: boolean;
}) {
  const router = useRouter();
  const supabase = createClient();
  const [busy, setBusy] = useState(false);

  if (status !== "open") {
    return <p className="text-xs text-subtle">This request is {status}.</p>;
  }

  async function onDelete() {
    if (!confirm("Delete this request and its time slots? This can't be undone.")) return;
    setBusy(true);

    // Defensive re-check: don't delete if anything got booked since the page load.
    // A 'booked' window blocks it ('closed' just means replaced by a time edit), and
    // so does ANY session on the request (upcoming, awaiting reconfirmation, or
    // past) — the database won't delete a request that sessions point to.
    const [{ data: slots }, { data: sessions }] = await Promise.all([
      supabase.from("slot").select("status").eq("request_id", requestId),
      supabase.from("session").select("id").eq("request_id", requestId).limit(1),
    ]);
    const hasBookedSlot = (slots ?? []).some((s) => (s as { status: string }).status === "booked");
    if (hasBookedSlot || (sessions ?? []).length > 0) {
      setBusy(false);
      alert(
        "This request has a mock session linked to it (upcoming, awaiting reconfirmation, or past), so it can't be deleted. Use “Close request” instead.",
      );
      router.refresh();
      return;
    }

    // Deleting the request cascades to its slots (FK ON DELETE CASCADE in 0001).
    const { error } = await supabase.from("request").delete().eq("id", requestId);
    setBusy(false);
    if (error) {
      alert(`Could not delete: ${error.message}`);
      return;
    }
    router.refresh();
  }

  async function onClose() {
    if (
      !confirm(
        "Close this request? No one new can book it, and pending invites and raised hands on it are withdrawn. Mocks already booked stay booked.",
      )
    )
      return;
    setBusy(true);
    const r = await closeRequest(requestId);
    setBusy(false);
    if (!r.ok) {
      alert((r.reason && CLOSE_ERRORS[r.reason]) || "Couldn't close this request. Please try again.");
    }
    router.refresh();
  }

  return (
    <div className="flex items-center gap-4">
      {/* Editing is always available while the request is open — the 4c flow
          (revoke + reconfirm vs notify) governs changes. */}
      <Link
        href={`/request/${requestId}/edit`}
        className="text-sm font-medium text-muted transition-colors hover:text-foreground"
      >
        Edit
      </Link>
      {!canDelete ? (
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          className="text-sm font-medium text-danger transition-opacity hover:opacity-80 disabled:opacity-50"
        >
          {busy ? "Closing…" : "Close request"}
        </button>
      ) : (
        <button
          type="button"
          onClick={onDelete}
          disabled={busy}
          className="text-sm font-medium text-danger transition-opacity hover:opacity-80 disabled:opacity-50"
        >
          {busy ? "Deleting…" : "Delete"}
        </button>
      )}
    </div>
  );
}
