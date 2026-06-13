import {
  type Learner,
  type RequestRow,
  candidateSeniority,
  seniorityIndex,
  normalizedOutput,
} from "./types.ts";

// ---- Tunable weights (all in one place) ------------------------------------
export const WEIGHTS = {
  DOMAIN_PRIMARY: 50, // request domain == candidate primary domain
  DOMAIN_SECONDARY: 25, // == candidate secondary domain
  DOMAIN_ROLE: 20, // == candidate role domain
  SENIORITY_EQUAL: 30, // same seniority bucket
  SENIORITY_STEP_PENALTY: 10, // subtracted per step of seniority gap (never below 0)
  TARGET_COMPANY: 20, // shares a target/recent company with the request
  LANGUAGE: 10, // same primary language as the requester
  TECH_OVERLAP_EACH: 5, // per overlapping skill/tech keyword
  TECH_OVERLAP_MAX: 20, // cap on tech-overlap contribution
};

const norm = (s: unknown): string => String(s ?? "").trim().toLowerCase();

export function scoreCandidate(
  requester: Learner,
  request: RequestRow,
  candidate: Learner,
): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  // --- Domain alignment (best single match wins) ---
  const rd = request.role_domain;
  if (rd) {
    if (candidate.primary_domain === rd) {
      score += WEIGHTS.DOMAIN_PRIMARY;
      reasons.push(`Same primary domain (${rd})`);
    } else if (candidate.secondary_domain === rd) {
      score += WEIGHTS.DOMAIN_SECONDARY;
      reasons.push(`Shares secondary domain (${rd})`);
    } else if (candidate.role_domain === rd) {
      score += WEIGHTS.DOMAIN_ROLE;
      reasons.push(`Same role domain (${rd})`);
    }
  }

  // --- Seniority closeness (SOFT — never excludes) ---
  const reqIdx = seniorityIndex(request.level);
  const candSen = candidateSeniority(candidate);
  const candIdx = seniorityIndex(candSen);
  if (reqIdx >= 0 && candIdx >= 0) {
    const gap = Math.abs(reqIdx - candIdx);
    const senScore = Math.max(0, WEIGHTS.SENIORITY_EQUAL - gap * WEIGHTS.SENIORITY_STEP_PENALTY);
    if (senScore > 0) {
      score += senScore;
      reasons.push(gap === 0 ? `Seniority match (${candSen})` : `Close seniority (${candSen})`);
    }
  }

  // --- Target company overlap ---
  const tc = norm(request.target_company);
  if (tc) {
    const companies = [candidate.recent_company, ...(candidate.target_companies ?? [])]
      .filter(Boolean)
      .map(norm);
    if (companies.includes(tc)) {
      score += WEIGHTS.TARGET_COMPANY;
      reasons.push(`Shares target company (${request.target_company})`);
    }
  }

  // --- Language match (requester's language vs candidate's) ---
  const reqLang = norm(requester.primary_language);
  if (reqLang && norm(candidate.primary_language) === reqLang) {
    score += WEIGHTS.LANGUAGE;
    reasons.push(`Same language (${requester.primary_language})`);
  }

  // --- Tech / specialty overlap ---
  const candTerms = new Set(
    [...(candidate.tech_stack ?? []), ...(normalizedOutput(candidate).specialties ?? [])]
      .map(norm)
      .filter(Boolean),
  );
  const matched = new Set<string>();
  // Overlap with the requester's own tech stack.
  for (const t of (requester.tech_stack ?? []).map(norm)) {
    if (t && candTerms.has(t)) matched.add(t);
  }
  // Overlap with keywords mentioned in the request topic.
  const topic = norm(request.topic);
  if (topic) {
    for (const term of candTerms) {
      if (term.length >= 3 && topic.includes(term)) matched.add(term);
    }
  }
  if (matched.size > 0) {
    score += Math.min(WEIGHTS.TECH_OVERLAP_MAX, matched.size * WEIGHTS.TECH_OVERLAP_EACH);
    reasons.push(`Overlapping skills (${[...matched].slice(0, 3).join(", ")})`);
  }

  return { score, reasons };
}
