import type { createClient } from "@/utils/supabase/server";
import { countEligibleForRequests } from "@/lib/matching/counts";
import type { RequestRow } from "@/lib/matching/types";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export type RequestSignal = {
  potential: number; // deterministic eligible-candidate count (NOT AI ranking)
  raisedHands: number; // pending volunteer hand-raises awaiting the owner
  pendingSent: number; // pending requester→invitee invitations
  filled: number; // scheduled (booked) sessions
  hasSessions: boolean; // any session ever (any status) -> can't be deleted, only closed
};

type ReqInput = { id: string; cross_country_ok: boolean | null };

// One consolidated, cheap fetch of live signals for the owner's requests.
// - potential matches: deterministic eligible count (service-role pool filter).
// - raised hands / invites / booked: aggregate reads under the caller's session
//   (RLS lets the owner see invitations & sessions on their own requests).
export async function getRequestSignals(
  supabase: ServerClient,
  learnerId: string,
  requests: ReqInput[],
): Promise<Record<string, RequestSignal>> {
  const base: Record<string, RequestSignal> = {};
  for (const r of requests)
    base[r.id] = { potential: 0, raisedHands: 0, pendingSent: 0, filled: 0, hasSessions: false };
  const ids = requests.map((r) => r.id);
  if (ids.length === 0) return base;

  const reqRows: RequestRow[] = requests.map((r) => ({
    id: r.id,
    requester_id: learnerId,
    cross_country_ok: r.cross_country_ok,
    topic: null,
    role_domain: null,
    target_company: null,
    level: null,
    interview_types: null,
    status: null,
  }));

  const [eligible, invRes, sessRes] = await Promise.all([
    countEligibleForRequests(learnerId, reqRows),
    supabase.from("invitation").select("request_id, origin").in("request_id", ids).eq("status", "pending"),
    supabase.from("session").select("request_id, status").in("request_id", ids),
  ]);

  for (const id of ids) base[id].potential = eligible[id] ?? 0;

  for (const inv of (invRes.data as Array<{ request_id: string; origin: string }> | null) ?? []) {
    const s = base[inv.request_id];
    if (!s) continue;
    if (inv.origin === "volunteer_handraise") s.raisedHands += 1;
    else s.pendingSent += 1;
  }

  for (const se of (sessRes.data as Array<{ request_id: string; status: string }> | null) ?? []) {
    const s = base[se.request_id];
    if (!s) continue;
    s.hasSessions = true;
    if (se.status === "scheduled") s.filled += 1;
  }

  return base;
}
