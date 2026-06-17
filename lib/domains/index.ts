/**
 * lib/domains — THE single canonical primary-domain taxonomy, used system-wide.
 *
 * Everything that reads, writes, displays, validates, or matches a "domain"
 * (learner primary/secondary/role/target domain, request role_domain) imports
 * from here. There is NO other hardcoded domain list anywhere in the codebase.
 *
 * Each domain has a STABLE machine value (snake_case — what we store in the DB
 * and compare in matching) and a human LABEL (what we show in the UI). Changing a
 * label is safe; never change a machine value once data is stored against it.
 */

// 18 real domains + "other". Order is the display order in dropdowns.
export const DOMAIN_VALUES = [
  "backend_engineering",
  "full_stack_engineering",
  "frontend_engineering",
  "test_qa_engineering",
  "android_engineering",
  "ios_engineering",
  "ml_engineering",
  "data_engineering",
  "data_science",
  "data_analysis_business_analysis",
  "product_management",
  "technical_program_project_management",
  "engineering_management",
  "devops_engineering",
  "cloud_solution_architecture",
  "site_reliability_engineering",
  "cyber_security",
  "embedded_software_engineering",
  "other",
] as const;

export type DomainValue = (typeof DOMAIN_VALUES)[number];

const DOMAIN_LABELS: Record<DomainValue, string> = {
  backend_engineering: "Backend Engineering",
  full_stack_engineering: "Full Stack Engineering",
  frontend_engineering: "Frontend Engineering",
  test_qa_engineering: "Test / QA Engineering",
  android_engineering: "Android Engineering",
  ios_engineering: "iOS Engineering",
  ml_engineering: "ML Engineering",
  data_engineering: "Data Engineering",
  data_science: "Data Science",
  data_analysis_business_analysis: "Data Analysis / Business Analysis",
  product_management: "Product Management",
  technical_program_project_management: "Technical Program / Project Management",
  engineering_management: "Engineering Management",
  devops_engineering: "DevOps Engineering",
  cloud_solution_architecture: "Cloud / Solution Architecture",
  site_reliability_engineering: "Site Reliability Engineering",
  cyber_security: "Cyber Security / Security",
  embedded_software_engineering: "Embedded Software Engineering",
  other: "Other",
};

// { value, label } list for building dropdowns.
export const DOMAINS: ReadonlyArray<{ value: DomainValue; label: string }> = DOMAIN_VALUES.map(
  (value) => ({ value, label: DOMAIN_LABELS[value] }),
);

export function isValidDomain(v: string | null | undefined): v is DomainValue {
  return v != null && (DOMAIN_VALUES as readonly string[]).includes(v);
}

// Human label for a canonical machine value. Unknown/legacy values are returned
// unchanged (so nothing ever renders as blank).
export function domainLabel(v: string | null | undefined): string {
  return isValidDomain(v) ? DOMAIN_LABELS[v] : v ?? "";
}

// Display helper for ANY stored value (canonical OR legacy raw text/old taxonomy):
// resolves to the nearest canonical label, falling back to the raw value.
export function domainDisplay(v: string | null | undefined): string {
  if (!v) return "";
  const canon = toCanonicalDomain(v);
  return canon ? DOMAIN_LABELS[canon] : v;
}

// ---------------------------------------------------------------------------
// Deterministic best-effort mapping of arbitrary raw domain text / titles / old
// taxonomy values onto the canonical set. Used by the onboarding agent's
// fallback and as a read-time safety net for not-yet-normalized / legacy rows.
// Returns null when nothing confidently fits (callers may default to "other").
// An already-canonical machine value maps to itself.
// ---------------------------------------------------------------------------
const RULES: ReadonlyArray<[RegExp, DomainValue]> = [
  [/full[\s\-_]?stack/, "full_stack_engineering"],
  [/front[\s\-_]?end|frontend/, "frontend_engineering"],
  [/back[\s\-_]?end|backend|server[\s\-]?side/, "backend_engineering"],
  [/embedded|firmware/, "embedded_software_engineering"],
  [/android/, "android_engineering"],
  [/\bios\b|iphone|swift(ui)?/, "ios_engineering"],
  [/site reliability|\bsre\b/, "site_reliability_engineering"],
  [/dev[\s\-]?ops/, "devops_engineering"],
  [/cloud|solutions? architect|solution architecture/, "cloud_solution_architecture"],
  [/security|cyber|infosec|appsec/, "cyber_security"],
  [/machine learning|deep learning|\bml\b|\bdl\b|artificial intelligence|\bai\b|mlops|ml engineer/, "ml_engineering"],
  [/data[\s_]?ml|data\/ml/, "data_science"], // old lumped "data_ml" bucket
  [/data engineer|data engineering|\betl\b|data pipeline|data warehous/, "data_engineering"],
  [/data scien/, "data_science"],
  [/data analy|business analy|business intelligence|\bbi\b|analytics/, "data_analysis_business_analysis"],
  [/technical program|\btpm\b|program manage|project manage|\bpmp\b/, "technical_program_project_management"],
  [/product manage|product owner/, "product_management"],
  [/engineering manage|\bem\b|eng manage/, "engineering_management"],
  [/test engineer|quality assurance|\bqa\b|\bsdet\b|manual qa/, "test_qa_engineering"],
  [/software engineer|software engineering|\bswe\b|\bsde\b/, "backend_engineering"], // generic SWE -> backend (AI refines by context)
  [/\bproduct\b/, "product_management"], // old "product" taxonomy value
];

export function toCanonicalDomain(raw: string | null | undefined): DomainValue | null {
  const s = (raw ?? "").trim().toLowerCase();
  if (s === "") return null;
  if (isValidDomain(s)) return s; // already a canonical machine value
  if (s === "other" || s === "others") return "other";
  for (const [re, value] of RULES) {
    if (re.test(s)) return value;
  }
  return null;
}

// Like toCanonicalDomain but never null — defaults to "other".
export function canonicalOrOther(raw: string | null | undefined): DomainValue {
  return toCanonicalDomain(raw) ?? "other";
}
