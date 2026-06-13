// Shared interview-type vocabulary (used by the create form and the list page).
export const INTERVIEW_TYPES = [
  { value: "dsa", label: "Data Structures & Algorithms" },
  { value: "system_design", label: "System Design" },
  { value: "behavioral", label: "Behavioral / Leadership" },
  { value: "product_sense", label: "Product Sense" },
  { value: "ml_system_design", label: "ML System Design" },
  { value: "domain_specific", label: "Domain-specific" },
];

export function interviewTypeLabel(value: string): string {
  return INTERVIEW_TYPES.find((t) => t.value === value)?.label ?? value;
}
