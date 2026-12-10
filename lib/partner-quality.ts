// Private "was this partner useful?" checks (migration 0029). Pure helpers shared
// by matching (server), the session page (client) and the admin panel. Imported
// by lib/matching with an explicit .ts path, so keep it dependency-free.

export const NOT_USEFUL_REASONS = [
  { value: "not_prepared", label: "Wasn't prepared" },
  { value: "wrong_level_or_role", label: "Wrong level or role for me" },
  { value: "no_useful_feedback", label: "Feedback wasn't useful" },
  { value: "unprofessional", label: "Unprofessional" },
  { value: "other", label: "Something else" },
] as const;

export type NotUsefulReason = (typeof NOT_USEFUL_REASONS)[number]["value"];

export function reasonLabel(value: string): string {
  return NOT_USEFUL_REASONS.find((r) => r.value === value)?.label ?? value;
}

// Someone is "flagged" once at least this many partners said "not useful" AND
// those outnumber the "useful" answers. Flagged people rank lower in
// suggestions, are never pinned as pilot partners, and show up in the admin
// panel for review.
export const FLAG_MIN_NOT_USEFUL = 2;

export function isFlaggedPartner(useful: number, notUseful: number): boolean {
  return notUseful >= FLAG_MIN_NOT_USEFUL && notUseful > useful;
}
