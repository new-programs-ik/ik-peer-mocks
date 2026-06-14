import { callStructured, type Usage } from "../ai/structured.ts";
import { MODEL } from "../ai/client.ts";
import {
  FeedbackOutputSchema,
  SYSTEM_PROMPT,
  buildUserMessage,
  PROMPT_VERSION,
  type FeedbackInput,
} from "../../prompts/feedback-agent.v1.ts";

export type RawFeedback = {
  strengths: string | null;
  improvements: string | null;
  advice: string | null;
  overall: string | null;
};

export type FeedbackContext = {
  topic: string | null;
  interview_types: string[] | null;
};

// The tagged result. On AI success: polished_text + status 'ai'. On any
// failure: polished_text null + status 'fallback' (the recipient sees the raw
// feedback — feedback is NEVER lost or blocked by the AI).
export type PolishResult = {
  polished_text: string | null;
  status: "ai" | "fallback";
  model: string | null;
  prompt_version: string;
  usage: Usage | null;
};

// Polish one reviewer's written feedback. Tries the AI agent; on any failure
// returns a fallback instead of throwing — AI failure NEVER blocks saving.
export async function polishFeedback(
  raw: RawFeedback,
  context: FeedbackContext,
): Promise<PolishResult> {
  const input: FeedbackInput = { raw, context };
  try {
    const { data, usage } = await callStructured({
      system: SYSTEM_PROMPT,
      user: buildUserMessage(input),
      schema: FeedbackOutputSchema,
      model: MODEL,
      maxOutputTokens: 600,
    });
    return {
      polished_text: data.polished_text,
      status: "ai",
      model: MODEL,
      prompt_version: PROMPT_VERSION,
      usage,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[feedback] AI polish failed, keeping raw: ${msg}`);
    return {
      polished_text: null,
      status: "fallback",
      model: null,
      prompt_version: PROMPT_VERSION,
      usage: null,
    };
  }
}
