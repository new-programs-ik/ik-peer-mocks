"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { ConfirmInline } from "@/components/ui/confirm-inline";
import { InlineMessage } from "@/components/ui/inline-message";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { tryAction, actionMessage, CONNECTION_MESSAGE } from "@/lib/safe-action";
import { closeRequest } from "./actions";

const CLOSE_ERRORS: Record<string, string> = {
  awaiting_reconfirmation:
    "Someone is still picking a new time on this request, so it can't be closed yet. Try again once they've chosen or declined.",
  not_open: "This request is already closed.",
};

const HAS_MOCK =
  "This request has a mock linked to it (upcoming, waiting for a new time, or past), so it can't be deleted. Use “Close request” instead.";

// Edit + Delete (never booked) or Close (has had a booking — the database keeps
// those, so they can't be deleted) for the owner's open requests. Delete and
// Close are confirmed in the page, and anything that goes wrong is said in the
// page too (no browser pop-ups).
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
  const [asking, setAsking] = useState<"delete" | "close" | null>(null);
  const [busy, setBusy] = useState(false);
  // Shown inside the open confirmation (so the person can retry or back out).
  const [problem, setProblem] = useState<string | null>(null);
  // Shown under the buttons once the confirmation has closed.
  const [notice, setNotice] = useState<string | null>(null);

  if (status !== "open") {
    return <p className="text-xs text-subtle">This request is {status}.</p>;
  }

  async function onDelete() {
    setBusy(true);
    setProblem(null);
    const outcome = await tryAction(async () => {
      // Defensive re-check: don't delete if anything got booked since the page load.
      // A 'booked' window blocks it ('closed' just means replaced by a time edit), and
      // so does ANY session on the request (upcoming, awaiting reconfirmation, or
      // past) — the database won't delete a request that sessions point to.
      const [slotsRes, sessionsRes] = await Promise.all([
        supabase.from("slot").select("status").eq("request_id", requestId),
        supabase.from("session").select("id").eq("request_id", requestId).limit(1),
      ]);
      if (slotsRes.error || sessionsRes.error) return "failed" as const;
      const hasBookedSlot = (slotsRes.data ?? []).some((s) => (s as { status: string }).status === "booked");
      if (hasBookedSlot || (sessionsRes.data ?? []).length > 0) return "has_mock" as const;

      // Deleting the request cascades to its slots (FK ON DELETE CASCADE in 0001).
      const { error } = await supabase.from("request").delete().eq("id", requestId);
      if (error) {
        console.error("[request] delete failed:", error.message);
        return "failed" as const;
      }
      return "deleted" as const;
    });
    setBusy(false);

    if (outcome === "deleted") {
      setAsking(null);
      router.refresh(); // the card disappears
      return;
    }
    if (outcome === "has_mock") {
      setAsking(null);
      setNotice(HAS_MOCK);
      router.refresh(); // the card now offers "Close request"
      return;
    }
    setProblem(outcome === "failed" ? "Couldn't delete this request. Please try again." : CONNECTION_MESSAGE);
  }

  async function onClose() {
    setBusy(true);
    setProblem(null);
    const r = await tryAction(() => closeRequest(requestId));
    if (r && maybeConsentRedirect(r.reason)) return;
    setBusy(false);
    if (r?.ok) {
      setAsking(null);
      router.refresh();
      return;
    }
    setProblem(actionMessage(r, CLOSE_ERRORS, "Couldn't close this request. Please try again."));
    if (r) router.refresh(); // the server answered: what the card shows may be out of date
  }

  function ask(which: "delete" | "close") {
    setNotice(null);
    setProblem(null);
    setAsking(which);
  }

  return (
    <div>
      <div className="flex items-center gap-4" data-tour="req-edit">
        {/* Editing is always available while the request is open — the 4c flow
            (revoke + reconfirm vs notify) governs changes. */}
        <Link
          href={`/request/${requestId}/edit`}
          className="text-sm font-medium text-muted transition-colors hover:text-foreground"
        >
          Edit
        </Link>
        <button
          type="button"
          onClick={() => ask(canDelete ? "delete" : "close")}
          disabled={asking !== null}
          className="text-sm font-medium text-danger transition-opacity hover:opacity-80 disabled:opacity-50"
        >
          {canDelete ? "Delete" : "Close request"}
        </button>
      </div>

      <InlineMessage className="mt-2">{notice}</InlineMessage>

      {asking === "delete" && (
        <div className="mt-3">
          <ConfirmInline
            title="Delete this request?"
            body="The request and its free times are removed for good. This can't be undone."
            confirmLabel="Delete request"
            busyLabel="Deleting…"
            busy={busy}
            error={problem}
            onConfirm={onDelete}
            onCancel={() => setAsking(null)}
          />
        </div>
      )}
      {asking === "close" && (
        <div className="mt-3">
          <ConfirmInline
            title="Close this request?"
            body="No one new can book it, and invitations and raised hands still waiting on it are withdrawn. Mocks already booked stay booked."
            confirmLabel="Close request"
            busyLabel="Closing…"
            cancelLabel="Keep it open"
            busy={busy}
            error={problem}
            onConfirm={onClose}
            onCancel={() => setAsking(null)}
          />
        </div>
      )}
    </div>
  );
}
