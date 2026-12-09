// Shared interview-type vocabulary. The value is what's stored in
// request.interview_types; the label is what people (and the AI agents) see.
// Each role (canonical domain from lib/domains) offers its own short list —
// see TYPES_BY_DOMAIN — so a TPM or a data scientist sees their real rounds.
// Relative .ts import so node-run scripts (which reach this via lib/matching) work too.
import { isValidDomain, type DomainValue } from "../../lib/domains/index.ts";

export type InterviewType = { value: string; label: string };

// Every type that can be chosen today, in display order.
export const INTERVIEW_TYPES: InterviewType[] = [
  { value: "dsa", label: "Coding (DSA)" },
  { value: "system_design", label: "System design" },
  { value: "low_level_design", label: "Object-oriented / low-level design" },
  { value: "frontend_coding", label: "Frontend / UI coding" },
  { value: "frontend_system_design", label: "Frontend system design" },
  { value: "mobile_system_design", label: "Mobile system design" },
  { value: "test_strategy", label: "Test strategy & automation" },
  { value: "infra_scenarios", label: "Infrastructure & reliability scenarios" },
  { value: "security_scenarios", label: "Security scenarios" },
  { value: "embedded_concepts", label: "Embedded systems concepts" },
  { value: "ml_system_design", label: "ML system design" },
  { value: "ml_concepts", label: "ML concepts & theory" },
  { value: "sql_data_modelling", label: "SQL & data modelling" },
  { value: "stats_analytics_case", label: "Statistics & product analytics case" },
  { value: "data_pipeline_design", label: "Data pipeline design" },
  { value: "genai_system_design", label: "GenAI / LLM system design" },
  { value: "agentic_ai_design", label: "Agentic AI & AI agents" },
  { value: "applied_ai_coding", label: "Applied AI coding (LLM APIs, RAG)" },
  { value: "ai_product_sense", label: "AI product sense" },
  { value: "product_sense", label: "Product sense / design" },
  { value: "product_analytics", label: "Analytical & metrics" },
  { value: "product_execution", label: "Execution & strategy" },
  { value: "technical_for_pm", label: "Technical (for PMs)" },
  { value: "program_execution", label: "Program execution & delivery" },
  { value: "stakeholder_scenarios", label: "Stakeholder & cross-team scenarios" },
  { value: "people_management", label: "People management" },
  { value: "leadership_execution", label: "Leadership & execution" },
  { value: "behavioral", label: "Behavioral & leadership" },
  { value: "other", label: "Other (describe in the focus box)" },
];

// No longer offered, but older requests may hold them — keep their labels.
const LEGACY_TYPES: InterviewType[] = [{ value: "domain_specific", label: "Domain-specific" }];

// What each role is offered, in order. "behavioral" and "other" are appended
// for every role by typesForDomain.
export const TYPES_BY_DOMAIN: Record<Exclude<DomainValue, "other">, string[]> = {
  backend_engineering: ["dsa", "system_design", "low_level_design", "applied_ai_coding", "agentic_ai_design"],
  full_stack_engineering: ["dsa", "system_design", "low_level_design", "frontend_coding", "applied_ai_coding"],
  frontend_engineering: ["dsa", "frontend_coding", "frontend_system_design"],
  android_engineering: ["dsa", "mobile_system_design", "low_level_design"],
  ios_engineering: ["dsa", "mobile_system_design", "low_level_design"],
  test_qa_engineering: ["dsa", "test_strategy", "system_design"],
  devops_engineering: ["dsa", "system_design", "infra_scenarios"],
  site_reliability_engineering: ["dsa", "system_design", "infra_scenarios"],
  cloud_solution_architecture: ["dsa", "system_design", "infra_scenarios", "genai_system_design"],
  cyber_security: ["dsa", "security_scenarios", "system_design"],
  embedded_software_engineering: ["dsa", "embedded_concepts", "low_level_design"],
  ml_engineering: ["dsa", "ml_system_design", "ml_concepts", "genai_system_design", "agentic_ai_design", "applied_ai_coding"],
  data_science: ["ml_concepts", "sql_data_modelling", "stats_analytics_case", "dsa", "genai_system_design", "applied_ai_coding"],
  data_engineering: ["dsa", "sql_data_modelling", "data_pipeline_design", "system_design", "genai_system_design"],
  data_analysis_business_analysis: ["sql_data_modelling", "stats_analytics_case"],
  product_management: ["product_sense", "product_analytics", "product_execution", "technical_for_pm", "ai_product_sense"],
  technical_program_project_management: ["program_execution", "system_design", "stakeholder_scenarios"],
  engineering_management: ["people_management", "leadership_execution", "system_design", "dsa", "agentic_ai_design"],
};

const ALWAYS = ["behavioral", "other"];

function byValue(value: string): InterviewType | undefined {
  return INTERVIEW_TYPES.find((t) => t.value === value) ?? LEGACY_TYPES.find((t) => t.value === value);
}

// The types offered for a role. A blank, unknown or "other" role gets the full
// list, so nobody is ever stuck without a fitting option.
export function typesForDomain(domain: string | null | undefined): InterviewType[] {
  if (!isValidDomain(domain) || domain === "other") return INTERVIEW_TYPES;
  const values = [...TYPES_BY_DOMAIN[domain], ...ALWAYS];
  return values.map((v) => byValue(v)).filter((t): t is InterviewType => !!t);
}

// "dsa" -> "Coding (DSA)". Unknown values are shown as stored.
export function interviewTypeLabel(value: string): string {
  return byValue(value)?.label ?? value;
}
