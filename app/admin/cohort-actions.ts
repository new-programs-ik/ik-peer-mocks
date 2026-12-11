"use server";

import { randomInt } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminAction } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";
import { generateJoinCode } from "@/lib/cohorts";
import type { AdminMgmtResult } from "./actions";

const newCode = () => generateJoinCode((max) => randomInt(max));

// Create a cohort with a fresh join code (retries on the rare code clash).
export async function createCohort(nameRaw: string): Promise<AdminMgmtResult & { id?: string }> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };
  const name = (nameRaw ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 80) {
    return { ok: false, message: "Give the cohort a name (up to 80 characters)." };
  }
  const admin = createAdminClient();
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await admin
      .from("peer_cohort")
      .insert({ name, join_code: newCode(), created_by_learner_id: gate.ctx.learnerId })
      .select("id")
      .single();
    if (!error && data) {
      const id = data.id as string;
      await logAdmin(gate.ctx.learnerId, "create_cohort", { targetType: "peer_cohort", targetId: id, detail: { name } });
      return { ok: true, message: `Created ${name}.`, id };
    }
    if (error && error.code !== "23505") return { ok: false, message: `Couldn't create: ${error.message}` };
  }
  return { ok: false, message: "Couldn't create a unique link. Please try again." };
}

// Turn a cohort's join link off/on, or replace it (old code stops working).
export async function setCohortLink(cohortId: string, action: "off" | "on" | "new"): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };
  const patch =
    action === "off"
      ? { link_active: false }
      : action === "on"
        ? { link_active: true }
        : { link_active: true, join_code: newCode() };
  const { error } = await createAdminClient().from("peer_cohort").update(patch).eq("id", cohortId);
  if (error) {
    return {
      ok: false,
      message: error.code === "23505" ? "That new link clashed with another — try again." : `Couldn't update: ${error.message}`,
    };
  }
  await logAdmin(gate.ctx.learnerId, "set_cohort_link", { targetType: "peer_cohort", targetId: cohortId, detail: { action } });
  return {
    ok: true,
    message: action === "off" ? "Link turned off." : action === "on" ? "Link turned on." : "New link made. The old one no longer works.",
  };
}

// Move a learner to another cohort, or remove them from their cohort (null).
export async function moveLearnerCohort(learnerId: string, cohortId: string | null): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };
  const admin = createAdminClient();
  const { data: l } = await admin.from("learner").select("id, deleted_at").eq("id", learnerId).maybeSingle();
  if (!l || (l as { deleted_at: string | null }).deleted_at) return { ok: false, message: "That learner wasn't found." };
  if (cohortId) {
    const { data: c } = await admin.from("peer_cohort").select("id").eq("id", cohortId).maybeSingle();
    if (!c) return { ok: false, message: "That cohort wasn't found." };
  }
  const { error } = await admin
    .from("learner")
    .update(
      cohortId
        ? { peer_cohort_id: cohortId, peer_cohort_joined_at: new Date().toISOString() }
        : { peer_cohort_id: null, peer_cohort_joined_at: null },
    )
    .eq("id", learnerId);
  if (error) return { ok: false, message: `Couldn't update: ${error.message}` };
  await logAdmin(gate.ctx.learnerId, "move_learner_cohort", { targetType: "learner", targetId: learnerId, detail: { to: cohortId } });
  return { ok: true, message: cohortId ? "Moved to the cohort." : "Removed from their cohort." };
}

// Rename a cohort (the join link stays the same).
export async function renameCohort(cohortId: string, nameRaw: string): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };
  const name = (nameRaw ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 80) {
    return { ok: false, message: "Give the cohort a name (up to 80 characters)." };
  }
  const admin = createAdminClient();
  const { data: before } = await admin.from("peer_cohort").select("name").eq("id", cohortId).maybeSingle();
  if (!before) return { ok: false, message: "That cohort wasn't found." };
  const { error } = await admin.from("peer_cohort").update({ name }).eq("id", cohortId);
  if (error) return { ok: false, message: `Couldn't rename: ${error.message}` };
  await logAdmin(gate.ctx.learnerId, "rename_cohort", {
    targetType: "peer_cohort",
    targetId: cohortId,
    detail: { from: (before as { name: string }).name, to: name },
  });
  return { ok: true, message: `Renamed to ${name}.` };
}

// Delete a cohort. Members stay in the app but leave the cohort (their joined
// date and "invited by" are cleared too); its join link stops working and its
// emailed-invite log goes with it. The admin must type the exact cohort name.
export async function deleteCohort(cohortId: string, confirmName: string): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };
  const admin = createAdminClient();
  const { data: c } = await admin.from("peer_cohort").select("id, name").eq("id", cohortId).maybeSingle();
  const cohort = c as { id: string; name: string } | null;
  if (!cohort) return { ok: false, message: "That cohort wasn't found." };
  if ((confirmName ?? "").trim() !== cohort.name) {
    return { ok: false, message: "Type the cohort's exact name to confirm." };
  }

  const { data: members } = await admin.from("learner").select("id").eq("peer_cohort_id", cohort.id);
  const memberIds = ((members as Array<{ id: string }> | null) ?? []).map((m) => m.id);

  // Deleting the cohort unassigns members (FK set null) and removes its invite log (cascade).
  const { error } = await admin.from("peer_cohort").delete().eq("id", cohort.id);
  if (error) return { ok: false, message: `Couldn't delete: ${error.message}` };
  if (memberIds.length > 0) {
    await admin
      .from("learner")
      .update({ peer_cohort_joined_at: null, invited_by_learner_id: null })
      .in("id", memberIds)
      .is("peer_cohort_id", null);
  }

  await logAdmin(gate.ctx.learnerId, "delete_cohort", {
    targetType: "peer_cohort",
    targetId: cohort.id,
    detail: { name: cohort.name, members: memberIds.length },
  });
  return { ok: true, message: `Deleted ${cohort.name}.` };
}
