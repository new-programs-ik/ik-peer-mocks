"use server";

import { after } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { sendEmail } from "@/lib/email/client";
import { productFeedbackAlert } from "@/lib/email/templates";
import { appUrl } from "@/lib/app-url";
import { SUPPORT_EMAIL } from "@/lib/support";
import { readableName } from "@/lib/display-name";
import {
  DAILY_LIMIT,
  cleanFeedback,
  kindsLabel,
  pageLabel,
  type FeedbackInput,
  type FeedbackProblem,
} from "@/lib/product-feedback";
import { recentFeedbackCount, saveFeedback } from "@/lib/product-feedback-store";

export type SendFeedbackResult =
  | { ok: true }
  | { ok: false; reason: FeedbackProblem | "too_many" | "no_learner" | "error" };

// "Send feedback" (components/feedback/feedback-dialog.tsx). Any signed-in
// member may send it, whatever their consent or standing: it only reaches the
// IK team. Saved first; the email to the team goes after the reply, so it can
// neither slow the button down nor undo the save.
export async function sendProductFeedback(input: FeedbackInput): Promise<SendFeedbackResult> {
  const checked = cleanFeedback(input);
  if (!checked.ok) return { ok: false, reason: checked.reason };
  const f = checked.feedback;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, reason: "no_learner" };
  const { data } = await supabase
    .from("learner")
    .select("id, full_name, email, is_test_account")
    .eq("auth_user_id", user.id)
    .limit(1);
  const me = data?.[0] as
    | { id: string; full_name: string | null; email: string | null; is_test_account: boolean | null }
    | undefined;
  if (!me) return { ok: false, reason: "no_learner" };

  const sent = await recentFeedbackCount(me.id);
  if (sent === null) return { ok: false, reason: "error" };
  if (sent >= DAILY_LIMIT) return { ok: false, reason: "too_many" };
  if (!(await saveFeedback(me.id, f))) return { ok: false, reason: "error" };

  const alert = productFeedbackAlert({
    kindsLabel: kindsLabel(f.kinds),
    rating: f.rating,
    pageLabel: pageLabel(f.page),
    page: f.page,
    message: f.message,
    contact: f.contactOk
      ? { name: readableName(me.full_name) ?? "A member", email: me.email || user.email || "" }
      : null,
    isTest: me.is_test_account === true,
    adminUrl: `${appUrl()}/admin/feedback`,
  });
  after(async () => {
    await sendEmail({ to: SUPPORT_EMAIL, subject: alert.subject, html: alert.html, text: alert.text });
  });
  return { ok: true };
}
