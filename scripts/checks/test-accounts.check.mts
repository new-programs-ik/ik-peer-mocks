import assert from "node:assert/strict";

// Who may be suggested to whom (lib/matching/eligibility.ts). The same rules are
// applied in the database by lib/matching/pool.ts and migration 0034.
const { filterEligible } = await import(new URL("../../lib/matching/eligibility.ts", import.meta.url).href);

const base = {
  consent_status: "agreed",
  participation_mode: "named",
  deleted_at: null,
  email: "a@example.com",
  auth_user_id: "u",
  country: "India",
};
const person = (id: string, extra: Record<string, unknown> = {}) => ({ ...base, id, ...extra });
const request = { requester_id: "me", cross_country_ok: true };
const ids = (requester: unknown, pool: unknown[]) =>
  filterEligible(requester, request, pool).map((c: { id: string }) => c.id);

const ordinary = person("ordinary");
const tester = person("tester", { is_test_account: true });
const suspended = person("suspended", { suspended: true });

// An ordinary learner never sees a test account, and never a suspended person.
assert.deepEqual(ids(person("me"), [ordinary, tester, suspended]), ["ordinary"]);

// A test account only ever sees other test accounts.
assert.deepEqual(ids(person("me", { is_test_account: true }), [ordinary, tester, suspended]), ["tester"]);

// A suspended test account is hidden from other test accounts too.
assert.deepEqual(
  ids(person("me", { is_test_account: true }), [person("t2", { is_test_account: true, suspended: true })]),
  [],
);

console.log("test-account checks passed");
