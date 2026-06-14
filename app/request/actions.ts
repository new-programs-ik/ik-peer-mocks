"use server";

import { createClient } from "@/utils/supabase/server";
import { moderateText } from "@/lib/agents/moderation";

export type ModerationCheck = { allowed: boolean };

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
  const res = await moderateText(description, {
    surface: "request_description",
    relatedId: requestId ?? null,
    authorLearnerId,
  });
  return { allowed: res.allowed };
}
