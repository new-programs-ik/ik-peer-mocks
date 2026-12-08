// Shared level / seniority vocabulary (used by both request forms and every
// place a level is shown). The value is what's stored (request.level, the
// onboarding agent's seniority); the label is what people see.
export const LEVELS = [
  { value: "junior", label: "Junior" },
  { value: "mid", label: "Mid" },
  { value: "senior", label: "Senior" },
  { value: "staff_plus", label: "Staff+" },
];

// "staff_plus" -> "Staff+". Missing or unrecognised (e.g. the matcher's
// "unknown" bucket) -> null, so callers simply leave it out.
export function levelLabel(value: string | null | undefined): string | null {
  if (!value) return null;
  return LEVELS.find((l) => l.value === value)?.label ?? null;
}
