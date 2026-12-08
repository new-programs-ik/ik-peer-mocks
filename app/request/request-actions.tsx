"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";

// Edit/Delete controls shown only for the owner's open requests.
export function RequestActions({
  requestId,
  status,
  anyBooked,
}: {
  requestId: string;
  status: string;
  anyBooked: boolean;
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
        "This request has a mock session linked to it (upcoming, awaiting reconfirmation, or past), so it can't be deleted. It will close on its own when it expires.",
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
      {anyBooked ? (
        <span className="text-xs text-subtle">Delete locked (has a booked session)</span>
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
