// Feedback scorecard: which skills a partner rates (1–5) after a mock, chosen
// from the session's interview types, plus the "would you hire them for this
// round?" signal. Pure data + helpers — used by the feedback form (client), the
// submitFeedback action (server validation) and the received-feedback card.

export type SkillKey =
  | "problem_solving"
  | "coding"
  | "design_tradeoffs"
  | "technical_depth"
  | "product_thinking"
  | "analytics"
  | "structure"
  | "stakeholder"
  | "leadership"
  | "communication";

export const SKILLS: Record<SkillKey, { label: string; hint: string }> = {
  problem_solving: { label: "Problem solving", hint: "Breaks the problem down and finds a workable approach" },
  coding: { label: "Coding & correctness", hint: "Clean, working code; tests edge cases" },
  design_tradeoffs: { label: "Design & trade-offs", hint: "Sensible architecture; explains the trade-offs" },
  technical_depth: { label: "Technical depth", hint: "Knows the concepts and goes beyond the surface" },
  product_thinking: { label: "Product thinking", hint: "Starts from users and goals; prioritises well" },
  analytics: { label: "Data & metrics", hint: "Picks the right metrics and reasons with data" },
  structure: { label: "Structured thinking", hint: "Clear framework; answers stay organised" },
  stakeholder: { label: "Stakeholder management", hint: "Aligns people, handles conflict and trade-offs" },
  leadership: { label: "Leadership & ownership", hint: "Takes ownership; strong examples of impact" },
  communication: { label: "Communication", hint: "Explains thinking clearly as they go" },
};

export const SKILL_KEYS = Object.keys(SKILLS) as SkillKey[];

// The two skills each interview type is judged on, most important first.
const BY_TYPE: Record<string, SkillKey[]> = {
  dsa: ["problem_solving", "coding"],
  frontend_coding: ["problem_solving", "coding"],
  low_level_design: ["design_tradeoffs", "coding"],
  embedded_concepts: ["technical_depth", "problem_solving"],
  system_design: ["design_tradeoffs", "technical_depth"],
  frontend_system_design: ["design_tradeoffs", "technical_depth"],
  mobile_system_design: ["design_tradeoffs", "technical_depth"],
  ml_system_design: ["design_tradeoffs", "technical_depth"],
  data_pipeline_design: ["design_tradeoffs", "technical_depth"],
  genai_system_design: ["design_tradeoffs", "technical_depth"],
  agentic_ai_design: ["design_tradeoffs", "technical_depth"],
  applied_ai_coding: ["coding", "problem_solving"],
  ai_product_sense: ["product_thinking", "technical_depth"],
  infra_scenarios: ["design_tradeoffs", "technical_depth"],
  security_scenarios: ["technical_depth", "problem_solving"],
  test_strategy: ["technical_depth", "structure"],
  ml_concepts: ["technical_depth", "problem_solving"],
  sql_data_modelling: ["technical_depth", "problem_solving"],
  stats_analytics_case: ["analytics", "structure"],
  product_sense: ["product_thinking", "structure"],
  product_analytics: ["analytics", "product_thinking"],
  product_execution: ["structure", "product_thinking"],
  technical_for_pm: ["technical_depth", "product_thinking"],
  program_execution: ["structure", "stakeholder"],
  stakeholder_scenarios: ["stakeholder", "structure"],
  people_management: ["leadership", "stakeholder"],
  leadership_execution: ["leadership", "structure"],
  behavioral: ["leadership", "structure"],
  other: ["problem_solving", "technical_depth"],
  domain_specific: ["problem_solving", "technical_depth"],
};

const FALLBACK: SkillKey[] = ["problem_solving", "technical_depth", "structure"];
export const MAX_SKILLS = 4; // up to 3 type-specific skills + Communication

// The skills to rate for a session with these interview types: the first skill
// of each type, then the second ones, de-duplicated, capped at 3; Communication
// is always last. No (known) types → a general set.
export function rubricFor(interviewTypes: string[] | null | undefined): SkillKey[] {
  const lists = (interviewTypes ?? []).map((t) => BY_TYPE[t]).filter((l): l is SkillKey[] => !!l);
  const picked: SkillKey[] = [];
  for (let rank = 0; rank < 2; rank++) {
    for (const list of lists) {
      const s = list[rank];
      if (s && !picked.includes(s) && s !== "communication") picked.push(s);
    }
  }
  const core = (picked.length > 0 ? picked : FALLBACK).slice(0, MAX_SKILLS - 1);
  return [...core, "communication"];
}

export type HireSignal = "strong_no" | "no" | "yes" | "strong_yes";
export const HIRE_SIGNALS: { value: HireSignal; label: string }[] = [
  { value: "strong_no", label: "Strong no" },
  { value: "no", label: "No" },
  { value: "yes", label: "Yes" },
  { value: "strong_yes", label: "Strong yes" },
];

export function hireSignalLabel(v: string | null | undefined): string | null {
  return HIRE_SIGNALS.find((h) => h.value === v)?.label ?? null;
}

// Server-side shape check for what the form sends. Returns the cleaned values
// or null when anything is off (unknown skill, not an integer 1–5, too many).
export function cleanScorecard(
  skillRatings: unknown,
  hireSignal: unknown,
): { skill_ratings: Partial<Record<SkillKey, number>>; hire_signal: HireSignal | null } | null {
  if (!skillRatings || typeof skillRatings !== "object" || Array.isArray(skillRatings)) return null;
  const entries = Object.entries(skillRatings as Record<string, unknown>);
  if (entries.length === 0 || entries.length > MAX_SKILLS) return null;
  const out: Partial<Record<SkillKey, number>> = {};
  for (const [k, v] of entries) {
    if (!(SKILL_KEYS as string[]).includes(k)) return null;
    if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 5) return null;
    out[k as SkillKey] = v;
  }
  if (hireSignal !== null && hireSignal !== undefined && !HIRE_SIGNALS.some((h) => h.value === hireSignal)) {
    return null;
  }
  return { skill_ratings: out, hire_signal: (hireSignal as HireSignal | null | undefined) ?? null };
}
