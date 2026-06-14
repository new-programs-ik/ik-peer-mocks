import { callStructured } from "../ai/structured.ts";
import { MODEL } from "../ai/client.ts";
import { createAdminClient } from "../supabase/admin.ts";
import {
  ModerationOutputSchema,
  SYSTEM_PROMPT,
  buildUserMessage,
  PROMPT_VERSION,
} from "../../prompts/moderation-agent.v1.ts";

export type ModerationContext = {
  surface: string; // e.g. 'request_description' | 'feedback' | 'cancel_reason' | 'outcome_note'
  relatedId?: string | null; // request/session/feedback id when known
  authorLearnerId?: string | null;
};

// status 'checked' = the AI ran; 'failed_open' = the AI errored and we ALLOWED
// the text through (logged distinctly). Either way `allowed` is authoritative.
export type ModerationResult = {
  allowed: boolean;
  categories: string[];
  reason: string;
  status: "checked" | "failed_open";
};

const EXCERPT_MAX = 500;

// Write one audit row (best-effort, service-role; never throws).
async function logCheck(
  ctx: ModerationContext,
  text: string,
  result: "clean" | "flagged" | "failed_open",
  categories: string[] | null,
  withModel: boolean,
): Promise<void> {
  try {
    const admin = createAdminClient();
    await admin.from("moderation_log").insert({
      surface: ctx.surface,
      related_id: ctx.relatedId ?? null,
      author_learner_id: ctx.authorLearnerId ?? null,
      input_excerpt: text.slice(0, EXCERPT_MAX),
      result,
      categories: categories && categories.length > 0 ? categories : null,
      model: withModel ? MODEL : null,
      prompt_version: PROMPT_VERSION,
    });
  } catch (e) {
    console.error("[moderation] log write failed:", e instanceof Error ? e.message : e);
  }
}

// Screen one piece of user text. On AI failure, FAIL OPEN (allow) but log it as
// 'failed_open'. Empty/blank text is treated as clean and not logged (nothing to
// show another person). Always logs for non-empty checked text.
export async function moderateText(
  text: string,
  ctx: ModerationContext,
): Promise<ModerationResult> {
  if (!text || !text.trim()) {
    return { allowed: true, categories: [], reason: "", status: "checked" };
  }
  try {
    const { data } = await callStructured({
      system: SYSTEM_PROMPT,
      user: buildUserMessage(text, ctx.surface),
      schema: ModerationOutputSchema,
      model: MODEL,
      maxOutputTokens: 200,
    });
    const result = data.allowed ? "clean" : "flagged";
    await logCheck(ctx, text, result, data.categories, true);
    return {
      allowed: data.allowed,
      categories: data.categories,
      reason: data.reason,
      status: "checked",
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[moderation] AI failed, FAILING OPEN (allowed): ${msg}`);
    await logCheck(ctx, text, "failed_open", null, false);
    return { allowed: true, categories: [], reason: "", status: "failed_open" };
  }
}
