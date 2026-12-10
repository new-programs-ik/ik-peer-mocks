// Suggestion order for peer cohorts (spec 2026-12-11). Pure — shared by the
// matching engine (server) and the suggestions panel (client).

// 0 = same cohort as the requester, 1 = has signed in (another cohort or none),
// 2 = never signed in (imported list).
export type CohortGroup = 0 | 1 | 2;

export function cohortGroup(
  requesterCohortId: string | null | undefined,
  candidate: { peer_cohort_id?: string | null; auth_user_id?: string | null },
): CohortGroup {
  if (requesterCohortId && candidate.peer_cohort_id === requesterCohortId) return 0;
  return candidate.auth_user_id ? 1 : 2;
}

// 0–2: people in the request's role, by cohort group; 3–5: everyone else, same order.
export function rankGroup(roleMatch: boolean, group: CohortGroup): number {
  return (roleMatch ? 0 : 3) + group;
}

type Sortable = { pilotPartner?: boolean; rankGroup?: number; finalScore: number };

// IK pilot partners first, then rank group, then score.
export function compareSuggestions(a: Sortable, b: Sortable): number {
  return (
    Number(b.pilotPartner === true) - Number(a.pilotPartner === true) ||
    (a.rankGroup ?? 0) - (b.rankGroup ?? 0) ||
    b.finalScore - a.finalScore
  );
}
