"use server";

import { createClient } from "@/utils/supabase/server";
import { moderateText } from "@/lib/agents/moderation";

export type ModerationCheck = { allowed: boolean };

// Longest description the forms accept (also their textarea limit).
const MAX_DESCRIPTION_CHARS = 2000;

// Screen a request description BEFORE it is saved (create + edit, both paths).
// Resolves the caller's learner id for the audit log. Empty description is
// always allowed (nothing to show). On AI failure moderateText fails open.
export async function moderateRequestDescription(
  description: string,
  requestId?: string | null,
): Promise<ModerationCheck> {
  if (!description || !description.trim()) return { allowed: true };
  const supabase = await createClient();
  const { data } = await supabase.from("learner").select("id").limit(1);
  const authorLearnerId = (data?.[0]?.id as string | undefined) ?? null;
  // This calls the AI, so only signed-in members may use it, and an over-long
  // text is refused outright instead of being sent to it.
  if (!authorLearnerId || description.length > MAX_DESCRIPTION_CHARS) return { allowed: false };
  const res = await moderateText(description, {
    surface: "request_description",
    relatedId: requestId ?? null,
    authorLearnerId,
  });
  return { allowed: res.allowed };
}

export type CloseRequestResult = { ok: boolean; reason?: string };

// Owner closes one of their open requests (migration 0028 close_my_request):
// no one new can book it, open windows close, pending invites and raised hands
// are withdrawn; mocks already booked stay booked. Runs under the user's
// session (the function checks ownership via auth.uid()).
export async function closeRequest(requestId: string): Promise<CloseRequestResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("close_my_request", { p_request_id: requestId });
  if (error) return { ok: false, reason: "error" };
  const r = data as { ok: boolean; reason?: string };
  return { ok: r.ok, reason: r.reason };
}
