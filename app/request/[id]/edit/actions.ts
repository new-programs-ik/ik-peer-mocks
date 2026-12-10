"use server";

import { after } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireConsent } from "@/lib/consent";
import { notifyRequestUpdated } from "@/lib/email/notify";
import { syncCancelEventsForRequest } from "@/lib/calendar/sync";

// Drop the cached suggestions so the next "View suggestions" recomputes.
async function invalidateSuggestionsCache(requestId: string) {
  try {
    const admin = createAdminClient();
    await admin.from("request_suggestions_cache").delete().eq("request_id", requestId);
  } catch (e) {
    console.error("[suggestions-cache] invalidate failed:", e);
  }
}

export type EditResult = { ok: boolean; reason?: string; message?: string; editedLate?: boolean };

type Affected = { email: string | null; name: string | null };

export type RequestDetails = {
  topic: string;
  role_domain: string | null;
  target_company: string | null;
  level: string | null;
  interview_types: string[];
  description: string | null;
};

async function requesterName(supabase: Awaited<ReturnType<typeof createClient>>): Promise<string> {
  const { data } = await supabase.from("learner").select("full_name").limit(1);
  return (data?.[0]?.full_name as string | null) ?? "The requester";
}

// DETAIL-ONLY change -> notify affected people; nothing revoked.
export async function updateRequestDetails(
  requestId: string,
  fields: RequestDetails,
): Promise<EditResult> {
  const supabase = await createClient();
  const consent = await requireConsent(supabase);
  if (!consent.ok) return { ok: false, reason: consent.reason };
  const { data, error } = await supabase.rpc("update_request_details", {
    p_request_id: requestId,
    p_topic: fields.topic,
    p_role_domain: fields.role_domain,
    p_target_company: fields.target_company,
    p_level: fields.level,
    p_interview_types: fields.interview_types,
    p_description: fields.description,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as { ok: boolean; reason?: string; topic?: string | null; affected?: Affected[] };
  if (r.ok) {
    await invalidateSuggestionsCache(requestId);
    const name = await requesterName(supabase);
    after(async () => {
      try {
        await notifyRequestUpdated(r.affected ?? [], "notify", name, r.topic ?? null);
      } catch (e) {
        console.error("[email] notify(update_request_details) failed:", e);
      }
    });
  }
  return { ok: r.ok, reason: r.reason };
}

// TIME/SLOT change -> revoke pending invites + flip confirmed sessions to
// 'needs_reconfirmation'; email affected a reconfirm message.
export async function applyRequestSlotChanges(
  requestId: string,
  slots: { start: string; end: string }[],
): Promise<EditResult> {
  const supabase = await createClient();
  const consent = await requireConsent(supabase);
  if (!consent.ok) return { ok: false, reason: consent.reason };
  const { data, error } = await supabase.rpc("apply_request_slot_changes", {
    p_request_id: requestId,
    p_slots: slots,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  const r = data as {
    ok: boolean;
    reason?: string;
    topic?: string | null;
    affected?: Affected[];
    edited_late?: boolean;
  };
  if (r.ok) {
    await invalidateSuggestionsCache(requestId);
    // Old times are gone -> cancel calendar events for the revoked sessions.
    // Calendar + email run after the response is sent (best-effort).
    const name = await requesterName(supabase);
    after(async () => {
      await syncCancelEventsForRequest(requestId);
      try {
        await notifyRequestUpdated(r.affected ?? [], "reconfirm", name, r.topic ?? null);
      } catch (e) {
        console.error("[email] notify(apply_request_slot_changes) failed:", e);
      }
    });
  }
  return { ok: r.ok, reason: r.reason, editedLate: r.edited_late };
}
