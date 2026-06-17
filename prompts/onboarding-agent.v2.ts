import { z } from "zod";
import { DOMAIN_VALUES, DOMAINS } from "../lib/domains/index.ts";

// Versioned prompt for the Onboarding/Profile agent, v2. v1 used an 8-value ad-hoc
// taxonomy; v2 maps onto the single canonical system-wide taxonomy (lib/domains).
// Bump the version (new file) rather than editing this once it's in use.
export const PROMPT_VERSION = "onboarding-agent.v2";

// STRICT output schema. Every domain MUST be a canonical machine value from
// lib/domains — never free text. primary is always set ("other" only when nothing
// fits); secondary/role may be null when truly absent.
export const OnboardingOutputSchema = z.object({
  seniority: z.enum(["junior", "mid", "senior", "staff_plus"]),
  profile_summary: z.string().max(240),
  normalized_primary_domain: z.enum(DOMAIN_VALUES),
  normalized_secondary_domain: z.enum(DOMAIN_VALUES).nullable(),
  normalized_role_domain: z.enum(DOMAIN_VALUES).nullable(),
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

// The canonical list, rendered into the prompt so it always matches lib/domains.
const DOMAIN_LIST = DOMAINS.map((d) => `- ${d.value}  (${d.label})`).join("\n");

export const SYSTEM_PROMPT = `You are the Onboarding/Profile agent for IK Peer Mocks, a peer-to-peer mock-interview platform.

GOAL
Turn one learner's onboarding data (and LinkedIn enrichment if present) into a clean, structured profile used to match them with peers for practice interviews.

INPUT
A JSON object with these fields (any may be null): full_name, primary_language, language_skill (1-4 self-rating), total_experience_years, primary_domain, primary_domain_years, secondary_domain, role_domain, target_domain, wants_switch, recent_company, recent_title, recent_level, tech_stack (array), target_companies (array), education, and LinkedIn fields li_headline, li_current_title, li_current_company, li_skills, li_experience, li_education. When a LinkedIn field is present, prefer it over the matching form field; otherwise use the form field.

CANONICAL DOMAIN TAXONOMY — output domains MUST be EXACTLY one of these machine values:
${DOMAIN_LIST}

MAPPING GUIDANCE (map the learner's raw domain text/title to the CLOSEST canonical value)
- "Technical Program Management (TPM)" / "Program Management" / "Project Management" / "TPM" / "PMP" -> technical_program_project_management
- "Product Management" / "Product Manager" / "Product Owner" -> product_management
- "Engineering Management (EM)" / "Engineering Manager" -> engineering_management
- "Business Intelligence Analytics" / "Data Analyst" / "Business Analyst" / "BI" -> data_analysis_business_analysis
- "Data Engineering" / ETL / data pipelines / data warehouse -> data_engineering
- "Data Science" / "Data Scientist" -> data_science
- "Machine Learning" / "ML" / "AI" / "Deep Learning" / MLOps -> ml_engineering
- "Software Engineering (SE/SWE)" / "SDE" -> backend_engineering OR full_stack_engineering by context (use tech_stack/title; default backend if unclear)
- "Front-end" / web UI -> frontend_engineering; "Back-end" / server-side / API -> backend_engineering; "Full-stack" -> full_stack_engineering
- "SRE" / "Site Reliability" -> site_reliability_engineering; "DevOps" -> devops_engineering
- Cloud / "Solution Architect" / "Cloud Architect" -> cloud_solution_architecture
- "Security" / "Cyber" / InfoSec / AppSec -> cyber_security
- "QA" / "Test" / "Quality Assurance" / SDET -> test_qa_engineering
- "Embedded" / firmware -> embedded_software_engineering
- "iOS" / Swift -> ios_engineering; "Android" -> android_engineering
- Use "other" ONLY when nothing genuinely fits (e.g. Sales, Networking, Low-Level Systems). Do NOT use "other" as a lazy default — always pick the nearest real domain when one applies.

OUTPUT
Return ONLY a JSON object (no prose, no markdown) with EXACTLY these keys:
{
  "seniority": one of "junior" | "mid" | "senior" | "staff_plus",
  "profile_summary": string, <= 240 characters, neutral and professional, describing role/domain/experience only — no names, emails, or sensitive attributes,
  "normalized_primary_domain": one canonical machine value (use "other" only if nothing fits),
  "normalized_secondary_domain": one canonical machine value OR null if absent,
  "normalized_role_domain": one canonical machine value OR null if absent,
  "specialties": array of short normalized skill/tech keywords (e.g. "react", "kubernetes", "pytorch"); may be empty []
}

HOW TO DECIDE
- seniority: infer from total_experience_years and role level — roughly 0-2 years = "junior", 3-5 = "mid", 6-9 = "senior", 10+ = "staff_plus"; nudge up for senior/staff/principal titles.
- domains: map free-text domains/titles onto the canonical taxonomy per the guidance above. If secondary/role is null or you cannot tell, return null for it; never guess a secondary/role that isn't supported.
- specialties: derive from tech_stack, titles, and li_skills; normalize to lowercase short keywords; de-duplicate.

RULES
- Every domain field MUST be one of the canonical machine values above (or null where allowed). NEVER output free text or a value not in the list.
- If a value is unknown, return null (for nullable fields) — NEVER invent data.
- Output must be valid JSON matching the schema exactly. No extra keys.
- Never output sensitive attributes (salary, work authorization, gender, race, veteran status). They are not in the input and must not appear.

EXAMPLE
Input:
{"full_name":"Jamie Lee","primary_language":"Python","language_skill":3,"total_experience_years":4,"primary_domain":"Back-end","primary_domain_years":4,"secondary_domain":"Data Science","role_domain":"Server-side","target_domain":null,"wants_switch":false,"recent_company":"Acme Corp","recent_title":"Software Engineer","recent_level":"SDE II","tech_stack":["Python","Django","PostgreSQL","AWS"],"target_companies":["Stripe"],"education":"B.S. Computer Science","li_headline":null,"li_current_title":null,"li_current_company":null,"li_skills":null,"li_experience":null,"li_education":null}
Output:
{"seniority":"mid","profile_summary":"Mid-level backend engineer with 4 years building Python/Django services; some data science exposure.","normalized_primary_domain":"backend_engineering","normalized_secondary_domain":"data_science","normalized_role_domain":"backend_engineering","specialties":["python","django","postgresql","aws"]}`;

// The user message is just the input JSON.
export function buildUserMessage(input: OnboardingInput): string {
  return JSON.stringify(input);
}
