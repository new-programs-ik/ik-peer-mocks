import { z } from "zod";

// Versioned prompt for the Matching agent (Agent 2). Bump the version (new file)
// rather than editing this once it's in use, so results stay reproducible.
export const PROMPT_VERSION = "matching-agent.v1";

// Output schema. NOTE: the AI harness uses JSON-object mode, so the top level is
// an object with a `matches` array (max 5, best first), not a bare array.
export const MatchItemSchema = z.object({
  candidate_id: z.string(),
  confidence: z.enum(["high", "medium", "low"]),
  rationale: z.string().max(200),
});
export const MatchingOutputSchema = z.object({
  matches: z.array(MatchItemSchema).max(5),
});
export type MatchItem = z.infer<typeof MatchItemSchema>;

// Shape of the user message we send.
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
From a SHORTLIST of candidate people, choose and rank the best UP TO 5 matches for one requester to do a practice interview with.

INPUT (JSON)
- requester: what they want to practice — topic, role_domain, interview_types, level, target_company, and their tech_stack.
- candidates: an array. Each has a stable candidate_id plus: domain, role_domain, seniority, target_companies, recent_company, recent_title, tech_stack, specialties, profile_summary, and "reasons" (deterministic signals already computed by the system).

HOW TO CHOOSE
Favor candidates who fit what the requester wants to practice: same/related domain and role, relevant skills/tech overlap, and a useful seniority (equal is ideal; someone more senior is valuable; clearly more junior is less ideal). Use the provided "reasons" as evidence, but apply judgment to order them. Pick fewer than 5 if fewer are genuinely good.

OUTPUT
Return ONLY a JSON object, no prose or markdown:
{
  "matches": [
    { "candidate_id": "<one of the shortlisted ids>",
      "confidence": "high" | "medium" | "low",
      "rationale": "<= 200 chars, specific to THIS requester and candidate" }
  ]
}
- At most 5 items, ordered best first.

HARD RULES
- Use ONLY candidate_ids that appear in the provided shortlist. NEVER invent a candidate or an id.
- If a field is missing, do not assume or fabricate it.
- Do not consider or mention any sensitive attributes (none are provided).
- rationale must be grounded ONLY in the provided data and stay under 200 characters.`;

export function buildUserMessage(input: MatchingInput): string {
  return JSON.stringify(input);
}
