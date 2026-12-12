// Shared types + small helpers for the matching engine (server/script-only).

import { isValidDomain, toCanonicalDomain, type DomainValue } from "../domains/index.ts";

export type Learner = {
  id: string;
  full_name: string | null;
  country: string | null;
  primary_language: string | null;
  primary_domain: string | null;
  secondary_domain: string | null;
  role_domain: string | null;
  target_domain: string | null;
  total_experience_years: number | null;
  recent_company: string | null;
  recent_title: string | null;
  target_companies: string[] | null;
  tech_stack: string[] | null;
  normalized_profile: unknown;
  linkedin_url?: string | null;
  // Reachability (see isReachable in eligibility.ts).
  email?: string | null;
  auth_user_id?: string | null;
  // Consent / privacy (drives matchability + name anonymity).
  consent_status?: string | null;
  participation_mode?: string | null;
  deleted_at?: string | null;
  // IK-picked pilot partner (admin panel; migration 0029).
  pilot_partner?: boolean | null;
  // Admin controls (0025 / 0034): a suspended person is offered to no one; test
  // accounts and ordinary learners never see each other.
  suspended?: boolean | null;
  is_test_account?: boolean | null;
  // Private partner checks about this learner (attached from partner_review).
  useful_count?: number;
  not_useful_count?: number;
  // Peer cohort (0031) + the ordering group findMatches attaches.
  peer_cohort_id?: string | null;
  cohort_group?: number;
  rank_group?: number;
  // Reliability (attached from the reliability table; null/"New" = no history).
  reliability_score?: number | null;
  reliability_tier?: string | null;
  reliability_completed?: number | null;
};

export type RequestRow = {
  id: string;
  requester_id: string;
  topic: string | null;
  role_domain: string | null;
  target_company: string | null;
  level: string | null;
  interview_types: string[] | null;
  cross_country_ok: boolean | null;
  status: string | null;
};

export type ScoredCandidate = {
  id: string;
  name: string | null;
  domain: string | null;
  seniority: string;
  country: string | null;
  score: number;
  reasons: string[];
};

const SENIORITY_ORDER = ["junior", "mid", "senior", "staff_plus"];

// Read the onboarding agent's normalized output. Handles BOTH the nested shape
// we actually store ({ output: {...} }) and a flat shape, and missing data.
export function normalizedOutput(l: Learner): {
  seniority?: string;
  specialties?: string[];
  profile_summary?: string;
  primary_domain?: string;
  role_domain?: string;
} {
  const raw = l.normalized_profile as Record<string, unknown> | null;
  if (!raw || typeof raw !== "object") return {};
  const out = (raw.output as Record<string, unknown>) ?? raw;
  const seniority = typeof out.seniority === "string" ? out.seniority : undefined;
  const specialties = Array.isArray(out.specialties)
    ? (out.specialties as unknown[]).map(String)
    : undefined;
  const profile_summary =
    typeof out.profile_summary === "string" ? out.profile_summary : undefined;
  const primary_domain =
    typeof out.normalized_primary_domain === "string" ? out.normalized_primary_domain : undefined;
  const role_domain =
    typeof out.normalized_role_domain === "string" ? out.normalized_role_domain : undefined;
  return { seniority, specialties, profile_summary, primary_domain, role_domain };
}

// The candidate's CANONICAL primary/role domain for matching. A column that
// already holds a canonical value wins: that is either the learner's own pick
// from the profile form or the value the import batch wrote back, so a summary
// written before the learner changed their answers can't override them.
// Otherwise (legacy free text) prefer the agent's normalized output, then a
// keyword mapping of the raw column. Always canonical (or null when nothing
// fits) so domains are compared like-for-like.
export function candidatePrimaryDomain(l: Learner): DomainValue | null {
  if (isValidDomain(l.primary_domain)) return l.primary_domain;
  return toCanonicalDomain(normalizedOutput(l).primary_domain ?? l.primary_domain);
}
export function candidateRoleDomain(l: Learner): DomainValue | null {
  if (isValidDomain(l.role_domain)) return l.role_domain;
  return toCanonicalDomain(normalizedOutput(l).role_domain ?? l.role_domain);
}

// Fallback seniority bucket from years of experience.
export function seniorityBucket(years: number | null): string {
  if (years === null || years < 0) return "unknown";
  if (years <= 2) return "junior";
  if (years <= 5) return "mid";
  if (years <= 9) return "senior";
  return "staff_plus";
}

// The candidate's effective seniority: agent output if present, else derived
// from total_experience_years, else "unknown".
export function candidateSeniority(l: Learner): string {
  return normalizedOutput(l).seniority ?? seniorityBucket(l.total_experience_years);
}

// Index of a seniority label in the ordered scale, or -1 if unknown/missing.
export function seniorityIndex(label: string | null | undefined): number {
  if (!label) return -1;
  return SENIORITY_ORDER.indexOf(label);
}
