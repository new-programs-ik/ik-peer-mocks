import { callStructured, type Usage } from "../ai/structured.ts";
import { MODEL } from "../ai/client.ts";
import {
  OnboardingOutputSchema,
  SYSTEM_PROMPT,
  buildUserMessage,
  PROMPT_VERSION,
  TAXONOMY,
  type OnboardingInput,
  type OnboardingOutput,
} from "../../prompts/onboarding-agent.v1.ts";

// A learner row (the fields this agent reads). Matches the columns the run
// script selects.
export type LearnerRow = {
  full_name: string | null;
  primary_language: string | null;
  language_skill: number | null;
  total_experience_years: number | null;
  primary_domain: string | null;
  primary_domain_years: number | null;
  secondary_domain: string | null;
  role_domain: string | null;
  target_domain: string | null;
  wants_switch: boolean | null;
  recent_company: string | null;
  recent_title: string | null;
  recent_level: string | null;
  tech_stack: string[] | null;
  target_companies: string[] | null;
  education: string | null;
  li_headline: string | null;
  li_current_title: string | null;
  li_current_company: string | null;
  li_skills: unknown;
  li_experience: unknown;
  li_education: unknown;
};

// The tagged result we store in learner.normalized_profile.
export type NormalizeResult = {
  source: "ai" | "fallback";
  model: string | null;
  prompt_version: string;
  usage: Usage | null;
  output: OnboardingOutput;
};

// Build the agent input from a learner row (LinkedIn fields preferred when
// present; they're null for now, so this falls back to form data).
function buildInput(l: LearnerRow): OnboardingInput {
  return {
    full_name: l.full_name,
    primary_language: l.primary_language,
    language_skill: l.language_skill,
    total_experience_years: l.total_experience_years,
    primary_domain: l.primary_domain,
    primary_domain_years: l.primary_domain_years,
    secondary_domain: l.secondary_domain,
    role_domain: l.role_domain,
    target_domain: l.target_domain,
    wants_switch: l.wants_switch,
    recent_company: l.li_current_company ?? l.recent_company,
    recent_title: l.li_current_title ?? l.recent_title,
    recent_level: l.recent_level,
    tech_stack: l.tech_stack,
    target_companies: l.target_companies,
    education: l.education,
    li_headline: l.li_headline,
    li_current_title: l.li_current_title,
    li_current_company: l.li_current_company,
    li_skills: l.li_skills ?? null,
    li_experience: l.li_experience ?? null,
    li_education: l.li_education ?? null,
  };
}

const isTaxonomy = (v: string | null): v is (typeof TAXONOMY)[number] =>
  v !== null && (TAXONOMY as readonly string[]).includes(v);

// Deterministic, never-fails fallback used when the AI call/validation fails.
function deterministicFallback(l: LearnerRow): OnboardingOutput {
  const years = l.total_experience_years ?? 0;
  const seniority =
    years <= 2 ? "junior" : years <= 5 ? "mid" : years <= 9 ? "senior" : "staff_plus";

  const primary = isTaxonomy(l.primary_domain) ? l.primary_domain : "other";
  const secondary = isTaxonomy(l.secondary_domain) ? l.secondary_domain : null;
  const role = isTaxonomy(l.role_domain) ? l.role_domain : null;

  const summary =
    `${seniority.replace("_", " ")} ${primary} profile` +
    (l.total_experience_years !== null ? `, ${l.total_experience_years} yrs experience` : "") +
    (l.primary_language ? `, ${l.primary_language}` : "");

  return {
    seniority,
    profile_summary: summary.slice(0, 240),
    normalized_primary_domain: primary,
    normalized_secondary_domain: secondary,
    normalized_role_domain: role,
    specialties: [],
  };
}

// Normalize one learner. Tries the AI agent; on any failure returns a
// deterministic fallback instead of throwing — AI failure NEVER blocks.
export async function normalizeLearner(learner: LearnerRow): Promise<NormalizeResult> {
  try {
    const { data, usage } = await callStructured({
      system: SYSTEM_PROMPT,
      user: buildUserMessage(buildInput(learner)),
      schema: OnboardingOutputSchema,
      model: MODEL,
    });
    return {
      source: "ai",
      model: MODEL,
      prompt_version: PROMPT_VERSION,
      usage,
      output: data,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[onboarding] AI failed, using deterministic fallback: ${msg}`);
    return {
      source: "fallback",
      model: null,
      prompt_version: PROMPT_VERSION,
      usage: null,
      output: deterministicFallback(learner),
    };
  }
}
