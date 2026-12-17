import assert from "node:assert/strict";

// The "Browse ... open requests" button on Home counts the requests you could
// join. One request is "1 open request", not "1 open requests".
const h = await import(new URL("../../lib/home-labels.ts", import.meta.url).href);

assert.equal(h.openRequestsLabel(1), "1 open request");
assert.equal(h.openRequestsLabel(2), "2 open requests");
assert.equal(h.openRequestsLabel(14), "14 open requests");
// None to join: no number at all.
assert.equal(h.openRequestsLabel(0), "open requests");

assert.equal(h.browseLabel(1), "Browse 1 open request");
assert.equal(h.browseLabel(3), "Browse 3 open requests");
assert.equal(h.browseLabel(0), "Browse open requests");

// The "line up a mock" headline. Until the first mock is done it must not say
// "next": the "Your first mock" list sits right under it.
assert.deepEqual(h.lineUpLabel(0), { eyebrow: "Rep one", title: "Line up your first mock" });
assert.deepEqual(h.lineUpLabel(1), { eyebrow: "Ready for the next rep", title: "Line up your next mock" });
assert.deepEqual(h.lineUpLabel(12), h.lineUpLabel(1));

console.log("home-labels checks passed");
