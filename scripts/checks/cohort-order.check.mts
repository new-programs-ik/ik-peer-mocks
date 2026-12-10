import assert from "node:assert/strict";

const o = await import(new URL("../../lib/matching/cohort-order.ts", import.meta.url).href);

assert.equal(o.cohortGroup("c1", { peer_cohort_id: "c1", auth_user_id: "u" }), 0);
assert.equal(o.cohortGroup("c1", { peer_cohort_id: "c2", auth_user_id: "u" }), 1);
assert.equal(o.cohortGroup("c1", { peer_cohort_id: null, auth_user_id: "u" }), 1);
assert.equal(o.cohortGroup("c1", { peer_cohort_id: null, auth_user_id: null }), 2);
assert.equal(o.cohortGroup(null, { peer_cohort_id: null, auth_user_id: "u" }), 1);
assert.equal(o.cohortGroup(null, { peer_cohort_id: null, auth_user_id: null }), 2);

assert.equal(o.rankGroup(true, 0), 0);
assert.equal(o.rankGroup(true, 2), 2);
assert.equal(o.rankGroup(false, 0), 3);
assert.equal(o.rankGroup(false, 2), 5);

const list = [
  { id: "imported-role", pilotPartner: false, rankGroup: 2, finalScore: 99 },
  { id: "cohort-other-role", pilotPartner: false, rankGroup: 3, finalScore: 95 },
  { id: "cohort-role", pilotPartner: false, rankGroup: 0, finalScore: 60 },
  { id: "pilot", pilotPartner: true, rankGroup: 1, finalScore: 50 },
  { id: "joined-role", pilotPartner: false, rankGroup: 1, finalScore: 70 },
  { id: "old-cache", finalScore: 80 }, // cached before cohorts: no rankGroup → treated as 0
];
assert.deepEqual(
  [...list].sort(o.compareSuggestions).map((x: { id: string }) => x.id),
  ["pilot", "old-cache", "cohort-role", "joined-role", "imported-role", "cohort-other-role"],
);

console.log("cohort-order checks passed");
