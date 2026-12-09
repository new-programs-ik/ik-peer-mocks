import { callStructured, type Usage } from "../ai/structured.ts";
import { MODEL } from "../ai/client.ts";
import {
  MatchingOutputSchema,
  SYSTEM_PROMPT,
  buildUserMessage,
  type MatchItem,
  type MatchingInput,
} from "../../prompts/matching-agent.v3.ts";
import {
  type Learner,
  type RequestRow,
  candidateSeniority,
  normalizedOutput,
  candidatePrimaryDomain,
  candidateRoleDomain,
} from "./types.ts";
import { domainDisplay } from "../domains/index.ts";
import { interviewTypeLabel } from "../../app/request/interview-types.ts";

// One scored candidate from the deterministic baseline (the AI's shortlist input).
export type ShortlistEntry = { learner: Learner; score: number; reasons: string[] };

// Ask the AI to re-rank the deterministic shortlist into the best up-to-5.
// Validates that every returned candidate_id is actually in the shortlist; if
// not (or the call/validation fails), THROWS so the caller can fall back.
export async function aiRankCandidates(
  requester: Learner,
  request: RequestRow,
  shortlist: ShortlistEntry[],
): Promise<{ ranked: MatchItem[]; usage: Usage }> {
  const input: MatchingInput = {
    requester: {
      topic: request.topic,
      role_domain: domainDisplay(request.role_domain) || null,
      // Readable names ("Coding (DSA)"), not stored codes, so the AI understands them.
      interview_types: (request.interview_types ?? []).map(interviewTypeLabel),
      level: request.level,
      target_company: request.target_company,
      tech_stack: requester.tech_stack,
    },
    candidates: shortlist.map((e) => {
      const c = e.learner;
      const np = normalizedOutput(c);
      return {
        candidate_id: c.id,
        domain: domainDisplay(candidatePrimaryDomain(c)) || null,
        role_domain: domainDisplay(candidateRoleDomain(c)) || null,
        seniority: candidateSeniority(c),
        target_companies: c.target_companies,
        recent_company: c.recent_company,
        recent_title: c.recent_title,
        tech_stack: c.tech_stack,
        specialties: np.specialties ?? [],
        profile_summary: np.profile_summary ?? null,
        reasons: e.reasons,
      };
    }),
  };

  const { data, usage } = await callStructured({
    system: SYSTEM_PROMPT,
    user: buildUserMessage(input),
    schema: MatchingOutputSchema,
    model: MODEL,
    maxOutputTokens: 800,
  });

  // The AI must never invent candidates: every id must be in the shortlist.
  const allowed = new Set(shortlist.map((e) => e.learner.id));
  for (const m of data.matches) {
    if (!allowed.has(m.candidate_id)) {
      throw new Error(`AI returned a candidate_id not in the shortlist: ${m.candidate_id}`);
    }
  }

  // Clamp relevance_score into 0-100 (safety net around the model's output).
  const ranked: MatchItem[] = data.matches.map((m) => ({
    ...m,
    relevance_score: Math.max(0, Math.min(100, Math.round(m.relevance_score))),
  }));

  return { ranked, usage };
}
