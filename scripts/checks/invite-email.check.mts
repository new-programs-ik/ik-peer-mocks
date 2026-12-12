import assert from "node:assert/strict";

// The "you were invited to a mock" email (lib/email/templates.ts).
const t = await import(new URL("../../lib/email/templates.ts", import.meta.url).href);
const base = { inviterName: "Asha", topic: "System design", appUrl: "https://x.app" };

// Someone who already uses the app: the short email, unchanged.
const member = t.invitationReceived(base);
assert.equal(member.subject, "Asha invited you to a mock interview");
assert.ok(member.html.includes("because you use IK Peer Mocks"));
assert.ok(!member.text.includes("Interview Kickstart"));

// Someone who has never signed in: say what this is, how to get in and how to
// opt out, and never claim they already use it.
const cold = t.invitationReceived({ ...base, neverJoined: true });
assert.equal(cold.subject, "Asha invited you to a mock interview on IK Peer Mocks");
for (const body of [cold.html, cold.text]) {
  assert.ok(body.includes("Interview Kickstart"), "explains whose tool this is");
  assert.ok(body.includes("sign in with this email address"), "says how to get in");
  assert.ok(body.includes("reply to this email"), "offers a way out");
  assert.ok(!body.includes("because you use IK Peer Mocks"), "does not claim they use it");
}
assert.ok(cold.html.includes("https://x.app/invitations"));

// Buttons use the app's blue (the old teal went with the redesign).
for (const body of [member.html, cold.html]) {
  assert.ok(body.includes("background:#1A6FD1"), "button is IK blue");
  assert.ok(!body.includes("#0e7490"), "no old teal left");
}

console.log("invite-email checks passed");
