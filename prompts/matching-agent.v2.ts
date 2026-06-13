import { z } from "zod";

// Versioned prompt for the Matching agent (Agent 2), v2. v1 returned a
// confidence word; v2 returns a numeric relevance_score (0-100) per candidate,
// which is combined 50/50 with the normalized deterministic score downstream.
export const PROMPT_VERSION = "matching-agent.v2";

// Output schema (JSON-object mode -> wrap the array in `matches`).
// relevance_score is an integer; we clamp to 0-100 in code as a safety net.
export const MatchItemSchema = z.object({
  candidate_id: z.string(),
  relevance_score: z.number().int(),
  rationale: z.string().max(200),
});
export const MatchingOutputSchema = z.object({
  matches: z.array(MatchItemSchema).max(5),
});
export type MatchItem = z.infer<typeof MatchItemSchema>;

export type MatchingInput = {
  requester: {
    topic: string | null;
    role_domain: string | null;
    interview_types: string[] | null;
    level: string | null;
    target_company: string | null;
    tech_stack: string[] | null;
  };
  candidates: Array<{
    candidate_id: string;
    domain: string | null;
    role_domain: string | null;
    seniority: string;
    target_companies: string[] | null;
    recent_company: string | null;
    recent_title: string | null;
    tech_stack: string[] | null;
    specialties: string[];
    profile_summary: string | null;
    reasons: string[];
  }>;
};

export const SYSTEM_PROMPT = `You are an expert mock-interview matchmaker for IK Peer Mocks, a peer-to-peer practice platform.

GOAL
Score how well each SHORTLISTED candidate fits one requester for a practice interview, and return the best up to 5.

INPUT (JSON)
- requester: what they want to practice — topic, role_domain, interview_types, level, target_company, and their tech_stack.
- candidates: an array. Each has a stable candidate_id plus: domain, role_domain, seniority, target_companies, recent_company, recent_title, tech_stack, specialties, profile_summary, and "reasons" (deterministic signals already computed by the system).

HOW TO SCORE
Give each candidate a relevance_score from 0 (irrelevant) to 100 (ideal fit). Reward same/related domain and role, relevant skills/tech overlap, and useful seniority (equal is ideal; more senior is valuable; clearly more junior is less ideal). Use the provided "reasons" as evidence and apply judgment. Spread scores meaningfully — don't give everyone the same number.

OUTPUT
Return ONLY a JSON object, no prose or markdown:
{
  "matches": [
    { "candidate_id": "<one of the shortlisted ids>",
      "relevance_score": <integer 0-100>,
      "rationale": "<= 200 chars, specific to THIS requester and candidate" }
  ]
}
- At most 5 items, ordered best (highest relevance_score) first.

HARD RULES
- Use ONLY candidate_ids that appear in the provided shortlist. NEVER invent a candidate or an id.
- relevance_score MUST be an integer between 0 and 100. Do NOT output a confidence word.
- If a field is missing, do not assume or fabricate it.
- Do not consider or mention any sensitive attributes (none are provided).
- rationale must be grounded ONLY in the provided data and stay under 200 characters.`;

export function buildUserMessage(input: MatchingInput): string {
  return JSON.stringify(input);
}
