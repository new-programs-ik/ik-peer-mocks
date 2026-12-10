import assert from "node:assert/strict";

const m = await import(new URL("../../lib/cohorts.ts", import.meta.url).href);
const by = "799e14a8-0ab7-4b74-b118-02988805970a";

assert.equal(m.normalizeJoinCode(" k7qm3xpa "), "K7QM3XPA");
assert.equal(m.normalizeJoinCode("K7QM3XP"), null); // too short
assert.equal(m.normalizeJoinCode("K7QM3XP0"), null); // 0 not in alphabet
assert.equal(m.normalizeJoinCode("COMPLETE"), null); // contains O → can't clash with /join/complete

let i = 0;
assert.equal(m.generateJoinCode(() => i++ % 32), "ABCDEFGH");
assert.ok(m.normalizeJoinCode(m.generateJoinCode((max: number) => Math.floor(Math.random() * max))));

assert.equal(m.buildJoinUrl("https://x.app/", "ABCDEFGH", by), `https://x.app/join/ABCDEFGH?by=${by}`);
assert.equal(m.buildJoinUrl("https://x.app", "ABCDEFGH", "nope"), "https://x.app/join/ABCDEFGH");

assert.deepEqual(m.parseJoinIntent(encodeURIComponent(m.encodeJoinIntent("ABCDEFGH", by))), { code: "ABCDEFGH", by });
assert.deepEqual(m.parseJoinIntent("abcdefgh"), { code: "ABCDEFGH", by: null });
assert.equal(m.parseJoinIntent("bad"), null);
assert.equal(m.parseJoinIntent(undefined), null);

assert.deepEqual(m.parseInviteEmails("A@x.com, b@y.org\nnot-an-email; a@x.com"), {
  valid: ["a@x.com", "b@y.org"],
  invalid: ["not-an-email"],
});

console.log("cohorts checks passed");
