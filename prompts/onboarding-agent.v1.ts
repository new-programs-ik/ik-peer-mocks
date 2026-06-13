import { z } from "zod";

// Versioned prompt for the Onboarding/Profile agent. Bump the version (new file)
// rather than editing this one once it's in use, so results stay reproducible.
export const PROMPT_VERSION = "onboarding-agent.v1";

// Fixed domain taxonomy — must match the importer and onboarding form.
export const TAXONOMY = [
  "backend",
  "frontend",
  "fullstack",
  "data_ml",
  "mobile",
  "devops",
  "product",
  "other",
] as const;

// STRICT output schema. primary domain is always one taxonomy value (use
// "other" when unclear); secondary/role domain may be null when truly absent —
// never invent them.
export const OnboardingOutputSchema = z.object({
  seniority: z.enum(["junior", "mid", "senior", "staff_plus"]),
  profile_summary: z.string().max(240),
  normalized_primary_domain: z.enum(TAXONOMY),
  normalized_secondary_domain: z.enum(TAXONOMY).nullable(),
  normalized_role_domain: z.enum(TAXONOMY).nullable(),
  specialties: z.array(z.string()),
});

export type OnboardingOutput = z.infer<typeof OnboardingOutputSchema>;

// What we feed the agent (form fields, plus LinkedIn enrichment if present).
export type OnboardingInput = {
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
  // LinkedIn enrichment (best-effort; null for now)
  li_headline: string | null;
  li_current_title: string | null;
  li_current_company: string | null;
  li_skills: unknown;
  li_experience: unknown;
  li_education: unknown;
};

export const SYSTEM_PROMPT = `You are the Onboarding/Profile agent for IK Peer Mocks, a peer-to-peer mock-interview platform.

GOAL
Turn one learner's onboarding data (and LinkedIn enrichment if present) into a clean, structured profile used to match them with peers for practice interviews.

INPUT
A JSON object with these fields (any may be null): full_name, primary_language, language_skill (1-4 self-rating), total_experience_years, primary_domain, primary_domain_years, secondary_domain, role_domain, target_domain, wants_switch, recent_company, recent_title, recent_level, tech_stack (array), target_companies (array), education, and LinkedIn fields li_headline, li_current_title, li_current_company, li_skills, li_experience, li_education. When a LinkedIn field is present, prefer it over the matching form field; otherwise use the form field.

DOMAIN TAXONOMY (use EXACTLY one of these strings)
backend, frontend, fullstack, data_ml, mobile, devops, product, other

OUTPUT
Return ONLY a JSON object (no prose, no markdown) with EXACTLY these keys:
{
  "seniority": one of "junior" | "mid" | "senior" | "staff_plus",
  "profile_summary": string, <= 240 characters, neutral and professional, describing role/domain/experience only — no names, emails, companies-as-PII beyond what's relevant, and no sensitive attributes,
  "normalized_primary_domain": one taxonomy value (use "other" if unclear),
  "normalized_secondary_domain": one taxonomy value OR null if absent,
  "normalized_role_domain": one taxonomy value OR null if absent,
  "specialties": array of short normalized skill/tech keywords (e.g. "react", "kubernetes", "pytorch"); may be empty []
}

HOW TO DECIDE
- seniority: infer from total_experience_years and role level — roughly 0-2 years = "junior", 3-5 = "mid", 6-9 = "senior", 10+ = "staff_plus"; nudge up for senior/staff/principal titles.
- domains: map free-text domains onto the taxonomy. If a field is null or you cannot tell, return null for secondary/role; never guess.
- specialties: derive from tech_stack, titles, and li_skills; normalize to lowercase short keywords; de-duplicate.

RULES
- If a value is unknown, return null (for nullable fields) — NEVER invent data.
- Output must be valid JSON matching the schema exactly. No extra keys.
- Never output sensitive attributes (salary, work authorization, gender, race, veteran status). They are not in the input and must not appear.

EXAMPLE
Input:
{"full_name":"Jamie Lee","primary_language":"Python","language_skill":3,"total_experience_years":4,"primary_domain":"Back-end","primary_domain_years":4,"secondary_domain":"Data Science","role_domain":"Server-side","target_domain":null,"wants_switch":false,"recent_company":"Acme Corp","recent_title":"Software Engineer","recent_level":"SDE II","tech_stack":["Python","Django","PostgreSQL","AWS"],"target_companies":["Stripe"],"education":"B.S. Computer Science","li_headline":null,"li_current_title":null,"li_current_company":null,"li_skills":null,"li_experience":null,"li_education":null}
Output:
{"seniority":"mid","profile_summary":"Mid-level backend engineer with 4 years of experience in Python/Django services; some data science exposure.","normalized_primary_domain":"backend","normalized_secondary_domain":"data_ml","normalized_role_domain":"backend","specialties":["python","django","postgresql","aws"]}`;

// The user message is just the input JSON.
export function buildUserMessage(input: OnboardingInput): string {
  return JSON.stringify(input);
}
