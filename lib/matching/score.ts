import {
  type Learner,
  type RequestRow,
  candidateSeniority,
  seniorityIndex,
  normalizedOutput,
  candidatePrimaryDomain,
  candidateRoleDomain,
} from "./types.ts";
import { toCanonicalDomain, domainLabel } from "../domains/index.ts";
import { isFlaggedPartner } from "../partner-quality.ts";

// ---- Tunable weights (all in one place) ------------------------------------
export const WEIGHTS = {
  // Domain is the strongest signal. Primary-domain and role-domain matches are
  // scored independently (a candidate can earn both). Secondary domain = 0.
  DOMAIN_PRIMARY: 60, // request.role_domain == candidate.primary_domain
  ROLE_MATCH: 50, // request.role_domain == candidate.role_domain

  // Seniority: asymmetric soft preference (never excludes).
  SENIORITY_EQUAL: 30, // same bucket
  SENIORITY_OVER_STEP: 3, // candidate MORE senior: tiny penalty per step above
  SENIORITY_UNDER_STEP: 12, // candidate MORE junior: real penalty per step below

  // Tech/skills overlap: strong — below domain/role, clearly above company/language.
  TECH_OVERLAP_EACH: 12, // per overlapping skill/keyword
  TECH_OVERLAP_MAX: 40, // cap on tech-overlap contribution

  TARGET_COMPANY: 8, // shares a target/recent company (lighter signal)
  LANGUAGE: 10, // same primary language as the requester
  RELIABILITY: 8, // modest; newcomers (no score) are neutral, never penalized

  // Repeated private "not useful" checks from past partners (see
  // lib/partner-quality.ts). A quiet penalty: no reason tag is shown, because
  // those answers are private. Not part of MAX_DETERMINISTIC_SCORE.
  NOT_USEFUL_PENALTY: 25,
};

// Sum of the maximum possible contribution of every signal. Used to normalize a
// raw deterministic score to 0-100. Derived from WEIGHTS so it stays in sync.
export const MAX_DETERMINISTIC_SCORE =
  WEIGHTS.DOMAIN_PRIMARY +
  WEIGHTS.ROLE_MATCH +
  WEIGHTS.SENIORITY_EQUAL +
  WEIGHTS.TECH_OVERLAP_MAX +
  WEIGHTS.TARGET_COMPANY +
  WEIGHTS.LANGUAGE;

// Normalize a raw deterministic score to an integer 0-100.
export function normalizeScore(raw: number): number {
  return Math.max(0, Math.min(100, Math.round((raw / MAX_DETERMINISTIC_SCORE) * 100)));
}

const norm = (s: unknown): string => String(s ?? "").trim().toLowerCase();

export function scoreCandidate(
  requester: Learner,
  request: RequestRow,
  candidate: Learner,
): { score: number; reasons: string[] } {
  let score = 0;
  const reasons: string[] = [];

  // --- Domain alignment: primary and role scored independently; secondary = 0 ---
  // Compare CANONICAL domain values on both sides (lib/domains) so the same
  // domain always matches regardless of how it was originally written.
  const rd = toCanonicalDomain(request.role_domain);
  if (rd) {
    if (candidatePrimaryDomain(candidate) === rd) {
      score += WEIGHTS.DOMAIN_PRIMARY;
      reasons.push(`Same primary domain (${domainLabel(rd)})`);
    }
    if (candidateRoleDomain(candidate) === rd) {
      score += WEIGHTS.ROLE_MATCH;
      reasons.push(`Same role domain (${domainLabel(rd)})`);
    }
  }

  // --- Seniority closeness (ASYMMETRIC soft preference — never excludes) ---
  const reqIdx = seniorityIndex(request.level);
  const candSen = candidateSeniority(candidate);
  const candIdx = seniorityIndex(candSen);
  if (reqIdx >= 0 && candIdx >= 0) {
    const gap = candIdx - reqIdx; // >0 candidate more senior, <0 more junior
    let senScore: number;
    let label: string;
    if (gap === 0) {
      senScore = WEIGHTS.SENIORITY_EQUAL;
      label = `Equal seniority (${candSen})`;
    } else if (gap > 0) {
      senScore = Math.max(0, WEIGHTS.SENIORITY_EQUAL - gap * WEIGHTS.SENIORITY_OVER_STEP);
      label = `More senior (great) (${candSen})`;
    } else {
      senScore = Math.max(0, WEIGHTS.SENIORITY_EQUAL - Math.abs(gap) * WEIGHTS.SENIORITY_UNDER_STEP);
      label = `More junior (less ideal) (${candSen})`;
    }
    score += senScore;
    reasons.push(label);
  }

  // --- Tech / specialty overlap (strong) ---
  const candTerms = new Set(
    [...(candidate.tech_stack ?? []), ...(normalizedOutput(candidate).specialties ?? [])]
      .map(norm)
      .filter(Boolean),
  );
  const matched = new Set<string>();
  for (const t of (requester.tech_stack ?? []).map(norm)) {
    if (t && candTerms.has(t)) matched.add(t);
  }
  const topic = norm(request.topic);
  if (topic) {
    for (const term of candTerms) {
      if (term.length >= 3 && topic.includes(term)) matched.add(term);
    }
  }
  if (matched.size > 0) {
    score += Math.min(WEIGHTS.TECH_OVERLAP_MAX, matched.size * WEIGHTS.TECH_OVERLAP_EACH);
    reasons.push(`Strong skills overlap (${[...matched].slice(0, 3).join(", ")})`);
  }

  // --- Target company overlap (lighter) ---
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

  // --- Reliability (modest bonus; newcomers with no score are neutral) ---
  const rel = candidate.reliability_score;
  const tier = candidate.reliability_tier;
  if (typeof rel === "number" && tier && tier !== "New") {
    score += Math.round(WEIGHTS.RELIABILITY * (rel / 100));
    reasons.push(`Reliability: ${tier}`);
  }

  // --- Private partner checks: quiet penalty, no reason shown ---
  if (isFlaggedPartner(candidate.useful_count ?? 0, candidate.not_useful_count ?? 0)) {
    score = Math.max(0, score - WEIGHTS.NOT_USEFUL_PENALTY);
  }

  return { score, reasons };
}
