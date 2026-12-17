// Server only: every read and write of public.product_feedback ("Send
// feedback"). The table is closed to the API (migration 0036), so all of it
// goes through the service-role client, and only after the caller has been
// checked: the signed-in member (app/feedback/actions.ts), an admin
// (/admin/feedback), or someone erasing an account. Never import this into
// client code, and never export these from a "use server" file: anyone signed
// in can call what such a file exports.
import { createAdminClient } from "@/lib/supabase/admin";
import type { CleanFeedback, FeedbackKind } from "@/lib/product-feedback";

// How many messages this member sent in the last 24 hours (null: couldn't tell).
export async function recentFeedbackCount(learnerId: string): Promise<number | null> {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count, error } = await createAdminClient()
    .from("product_feedback")
    .select("*", { count: "exact", head: true })
    .eq("learner_id", learnerId)
    .gte("created_at", since);
  if (error) {
    console.error(`[feedback] count failed: ${error.message}`);
    return null;
  }
  return count ?? 0;
}

export async function saveFeedback(learnerId: string, f: CleanFeedback): Promise<boolean> {
  const { error } = await createAdminClient().from("product_feedback").insert({
    learner_id: learnerId,
    rating: f.rating,
    kinds: f.kinds,
    message: f.message,
    page: f.page,
    contact_ok: f.contactOk,
  });
  if (error) {
    console.error(`[feedback] save failed: ${error.message}`);
    return false;
  }
  return true;
}

export type FeedbackListRow = {
  id: string;
  rating: number;
  kinds: FeedbackKind[];
  message: string;
  page: string | null;
  contactOk: boolean;
  createdAt: string;
  sender: { id: string; name: string | null; email: string | null; isTest: boolean } | null;
};

// Admin → Feedback shows the newest this many.
export const FEEDBACK_LIST_LIMIT = 500;

// Newest first, with who sent it. Throws when it can't be read, so the admin
// sees the error page rather than an empty list that looks like "no feedback".
export async function listFeedback(limit = FEEDBACK_LIST_LIMIT): Promise<FeedbackListRow[]> {
  const { data, error } = await createAdminClient()
    .from("product_feedback")
    .select("id, rating, kinds, message, page, contact_ok, created_at, learner:learner_id(id, full_name, email, is_test_account)")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`[feedback] list failed: ${error.message}`);
  type Row = {
    id: string;
    rating: number;
    kinds: FeedbackKind[];
    message: string;
    page: string | null;
    contact_ok: boolean;
    created_at: string;
    learner: { id: string; full_name: string | null; email: string | null; is_test_account: boolean | null } | null;
  };
  return ((data ?? []) as unknown as Row[]).map((r) => ({
    id: r.id,
    rating: r.rating,
    kinds: r.kinds,
    message: r.message,
    page: r.page,
    contactOk: r.contact_ok,
    createdAt: r.created_at,
    sender: r.learner
      ? { id: r.learner.id, name: r.learner.full_name, email: r.learner.email, isTest: r.learner.is_test_account === true }
      : null,
  }));
}

// "Erase everything" takes the person's feedback too, whoever starts it. Never
// throws: the account is erased either way, and a failure is logged.
export async function eraseFeedbackOf(learnerId: string): Promise<void> {
  try {
    const { error } = await createAdminClient().from("product_feedback").delete().eq("learner_id", learnerId);
    if (error) console.error(`[feedback] erase failed: ${error.message}`);
  } catch (e) {
    console.error("[feedback] erase failed:", e);
  }
}
