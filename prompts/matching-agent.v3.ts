// Versioned prompt for the Matching agent (Agent 2), v3. Same input, output
// schema and scoring as v2; adds two rationale rules after a test showed a
// self-contradicting reason ("Junior product manager with 7 years of
// experience" — the profile's seniority and its summary disagreed and the
// model repeated both).
import { SYSTEM_PROMPT as V2_SYSTEM_PROMPT } from "./matching-agent.v2.ts";

export {
  MatchItemSchema,
  MatchingOutputSchema,
  buildUserMessage,
} from "./matching-agent.v2.ts";
export type { MatchItem, MatchingInput } from "./matching-agent.v2.ts";

export const PROMPT_VERSION = "matching-agent.v3";

export const SYSTEM_PROMPT = `${V2_SYSTEM_PROMPT}
- rationale must never contradict itself or the data: don't pair a seniority label with experience that conflicts with it (e.g. never "junior ... with 7 years of experience"). If the seniority field and the profile_summary disagree, describe the relevant experience and leave the label out.
- Write seniority in plain words (junior, mid-level, senior, staff-level), never as codes like "staff_plus".`;
