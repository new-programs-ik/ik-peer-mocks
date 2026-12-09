// SERVER-ONLY. Hides a member's leftover imported profile once they've joined.
//
// Sign-in links a person to their imported profile by email. When they sign in
// with a different email (or the imported email is scrambled), the app creates
// a fresh profile and the imported copy stays behind, where matching could
// offer it to others as a separate person, or even to the member themselves.
//
// After a profile save we look for UNCLAIMED profiles with the same LinkedIn
// URL and take them out of matching by setting participation_mode = 'none'
// (the "not taking part" state). Nothing is deleted, and nothing from the old
// copy is shown to the member. If the copy's real owner ever signs in with its
// email, the normal consent step sets their participation again, so this is
// fully reversible. Each one is recorded in admin_audit_log.

import { createAdminClient } from "@/lib/supabase/admin";
import { logAdmin } from "@/lib/admin/audit";
import { linkedInKey, linkedInSearchFragment } from "@/app/onboarding/linkedin";

const MAX_CANDIDATES = 50;

// Escape LIKE wildcards so a handle like "jane_doe" is searched literally.
function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

// Never throws; returns how many duplicates were hidden (for logging/tests).
export async function retireDuplicateProfiles(
  keepLearnerId: string,
  linkedinUrl: string,
): Promise<number> {
  try {
    const key = linkedInKey(linkedinUrl);
    if (!key) return 0;

    const admin = createAdminClient();
    const { data: candidates, error } = await admin
      .from("learner")
      .select("id, linkedin_url")
      .ilike("linkedin_url", `%${escapeLike(linkedInSearchFragment(key))}%`)
      .is("auth_user_id", null)
      .eq("is_admin", false)
      .in("participation_mode", ["named", "anonymous"])
      .neq("id", keepLearnerId)
      .limit(MAX_CANDIDATES);
    if (error) {
      console.error(`[duplicates] search failed: ${error.message}`);
      return 0;
    }

    const dupes = (candidates ?? []).filter(
      (c) => linkedInKey(c.linkedin_url as string | null) === key,
    );

    let retired = 0;
    for (const d of dupes) {
      const id = d.id as string;
      // Re-check "unclaimed" in the update itself, in case the copy's owner
      // signed in a moment ago.
      const { data: updated, error: upErr } = await admin
        .from("learner")
        .update({ participation_mode: "none" })
        .eq("id", id)
        .is("auth_user_id", null)
        .select("id");
      if (upErr || !updated?.length) {
        if (upErr) console.error(`[duplicates] could not hide ${id}: ${upErr.message}`);
        continue;
      }
      retired++;

      // Pending invitations to/from the copy can never be answered; cancel them
      // the same way account removal does (no email for uncommitted invites).
      const { error: invErr } = await admin
        .from("invitation")
        .update({ status: "cancelled" })
        .eq("status", "pending")
        .or(`inviter_learner_id.eq.${id},invitee_learner_id.eq.${id}`);
      if (invErr) console.error(`[duplicates] could not cancel invites for ${id}: ${invErr.message}`);

      await logAdmin(null, "retire_duplicate_profile", {
        targetType: "learner",
        targetId: id,
        detail: { kept_learner_id: keepLearnerId, matched_on: "linkedin_url" },
      });
    }
    if (retired) console.log(`[duplicates] hid ${retired} duplicate profile(s) of ${keepLearnerId}`);
    return retired;
  } catch (err) {
    console.error("[duplicates] failed:", err instanceof Error ? err.message : err);
    return 0;
  }
}
