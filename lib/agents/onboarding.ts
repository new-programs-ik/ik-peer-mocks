import { callStructured, type Usage } from "../ai/structured.ts";
import { MODEL } from "../ai/client.ts";
import {
  OnboardingOutputSchema,
  SYSTEM_PROMPT,
  buildUserMessage,
  PROMPT_VERSION,
  type OnboardingInput,
  type OnboardingOutput,
} from "../../prompts/onboarding-agent.v2.ts";
import { toCanonicalDomain, canonicalOrOther } from "../domains/index.ts";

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
  // When source === "fallback", WHY the AI didn't produce a result:
  //   "validation" = the model replied but the output failed parse/schema (or the
  //                  request is malformed) — retrying won't help; the fallback is
  //                  final and safe to store.
  //   "transient"  = a rate-limit / network / server (429/5xx) glitch — the batch
  //                  runner should back off and retry, and skip (not store) if it
  //                  keeps failing, so a later re-run picks the learner up.
  // null when source === "ai".
  failure_kind: "transient" | "validation" | null;
};

// Classify a caught AI error so the batch runner can decide retry-vs-store.
function classifyFailure(err: unknown): "transient" | "validation" {
  const e = err as { status?: number; message?: string };
  const status = typeof e?.status === "number" ? e.status : undefined;
  const msg = (e?.message ?? String(err)).toLowerCase();
  // 400/422 — this specific request won't succeed on retry → use the fallback.
  if (status === 400 || status === 422) return "validation";
  // 429 / 5xx (rate-limit, server) → transient. 401/403 (auth) are also routed
  // here so the runner SKIPS rather than storing a bad fallback for everyone and
  // its circuit-breaker can stop a doomed run.
  if (status === 429 || status === 401 || status === 403 || (status !== undefined && status >= 500)) {
    return "transient";
  }
  // Parse/schema failures bubble up from callStructured with this message.
  if (msg.includes("callstructured failed after retry")) return "validation";
  // Network-ish / unknown → transient (retryable; never permanently stored).
  return "transient";
}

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

// Deterministic, never-fails fallback used when the AI call/validation fails.
// Maps raw domain text onto the canonical taxonomy (keyword best-effort), using
// "other" for the primary only when nothing fits, and null for secondary/role.
function deterministicFallback(l: LearnerRow): OnboardingOutput {
  const years = l.total_experience_years ?? 0;
  const seniority =
    years <= 2 ? "junior" : years <= 5 ? "mid" : years <= 9 ? "senior" : "staff_plus";

  const primary = canonicalOrOther(l.primary_domain);
  const secondary = toCanonicalDomain(l.secondary_domain);
  const role = toCanonicalDomain(l.role_domain);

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
      failure_kind: null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const failure_kind = classifyFailure(err);
    console.warn(`[onboarding] AI failed (${failure_kind}), using deterministic fallback: ${msg}`);
    return {
      source: "fallback",
      model: null,
      prompt_version: PROMPT_VERSION,
      usage: null,
      output: deterministicFallback(learner),
      failure_kind,
    };
  }
}
