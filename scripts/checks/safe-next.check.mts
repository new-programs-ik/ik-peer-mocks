import assert from "node:assert/strict";

// Where a "?next=" link may send someone after sign-in or consent (lib/safe-next.ts):
// only a path on this site, never another website.
const { safeNextPath } = await import(new URL("../../lib/safe-next.ts", import.meta.url).href);

assert.equal(safeNextPath("/request/new", "/home"), "/request/new");
assert.equal(safeNextPath("/mocks?tab=past&x=1", "/home"), "/mocks?tab=past&x=1");
for (const bad of ["//evil.com", "https://evil.com", "@evil.com", "/\\evil.com", "/a b", "", null, undefined]) {
  assert.equal(safeNextPath(bad, "/home"), "/home", `refuses ${String(bad)}`);
}
assert.equal(safeNextPath(undefined, "/dashboard"), "/dashboard");

console.log("safe-next checks passed");
