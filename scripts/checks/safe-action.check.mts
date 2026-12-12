import assert from "node:assert/strict";

// Calling the server from a button: lib/safe-action.ts, lib/consent-redirect.ts
// and lib/action-error.ts.
const s = await import(new URL("../../lib/safe-action.ts", import.meta.url).href);
const c = await import(new URL("../../lib/consent-redirect.ts", import.meta.url).href);
const e = await import(new URL("../../lib/action-error.ts", import.meta.url).href);

const realError = console.error;
const logged: string[] = [];
console.error = (...parts: unknown[]) => logged.push(parts.map(String).join(" "));

// A call that works hands back whatever the server said.
assert.deepEqual(await s.tryAction(async () => ({ ok: true, id: 7 })), { ok: true, id: 7 });

// A call that never reaches the server, or blows up, becomes null. It must not
// throw: a throw stops the click handler halfway and leaves the button on
// "Working…" until the page is reloaded.
assert.equal(
  await s.tryAction(async () => {
    throw new TypeError("Failed to fetch");
  }),
  null,
);
assert.equal(
  await s.tryAction(() => {
    throw new Error("thrown before any promise exists");
  }),
  null,
);
assert.equal(await s.tryAction(() => Promise.reject("a plain string")), null);

// What to tell the learner when an action did not go through.
const known = { not_cancellable: "This mock was just cancelled." };
// No answer at all: say it's the connection, not them.
assert.equal(s.actionMessage(null, known, "Couldn't cancel."), s.CONNECTION_MESSAGE);
// A reason this screen knows: its own words.
assert.equal(s.actionMessage({ ok: false, reason: "not_cancellable" }, known, "x"), "This mock was just cancelled.");
// A suspended account gets the suspension notice on every screen.
assert.equal(s.actionMessage({ ok: false, reason: "account_suspended" }, known, "x"), c.SUSPENDED_MESSAGE);
// Anything else: the screen's fallback sentence.
assert.equal(s.actionMessage({ ok: false, reason: "error" }, known, "Couldn't cancel. Please try again."), "Couldn't cancel. Please try again.");
// The server's own text is never shown, even if a result still carries one.
assert.equal(
  s.actionMessage({ ok: false, reason: "error", message: 'duplicate key value violates unique constraint "x"' }, known, "Couldn't cancel."),
  "Couldn't cancel.",
);
// The connection message is written for a learner, not a developer.
assert.ok(!/fetch|server action|undefined|null|exception/i.test(s.CONNECTION_MESSAGE));

// Being sent to the rules page keeps the way back to where they were.
assert.equal(c.consentUrl("/mocks?tab=invitations"), "/consent?next=%2Fmocks%3Ftab%3Dinvitations");
assert.equal(c.consentUrl("/sessions/abc"), "/consent?next=%2Fsessions%2Fabc");

// Server side: the real error is logged with where it happened, and the answer
// sent to the browser carries no message.
logged.length = 0;
assert.deepEqual(e.failed("cancel_session", { message: "permission denied for table session" }), { ok: false, reason: "error" });
assert.equal(logged.length, 1);
assert.ok(logged[0].includes("cancel_session") && logged[0].includes("permission denied for table session"));
assert.deepEqual(e.failed("raise_hand", null), { ok: false, reason: "error" });

console.error = realError;
console.log("safe-action checks passed");
