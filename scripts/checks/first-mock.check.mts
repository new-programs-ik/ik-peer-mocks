import assert from "node:assert/strict";

// The "Your first mock" checklist on Home: which steps are ticked, which one is
// next, and what it says to do. Every situation from brand new to first scorecard.
const { firstMock } = await import(new URL("../../lib/first-mock.ts", import.meta.url).href);

type Step = { key: string; title: string; state: string; body?: string; actions?: { label: string; href: string; main?: boolean }[] };
const NEW = {
  agreed: true, openRequests: 0, invitesSent: 0, handsRaised: 0, invitedBy: [] as (string | null)[],
  handsFrom: [] as (string | null)[], toReconfirm: 0, next: null, owed: null, finished: 0,
  staleRequests: 0, staleRequestId: null as string | null,
};
const list = (f: object) => firstMock({ ...NEW, ...f });
const states = (f: object) => list(f).steps.map((s: Step) => s.state);
const now = (f: object): Step => {
  const on = list(f).steps.filter((s: Step) => s.state === "now");
  assert.equal(on.length, 1, "exactly one step is the next one");
  return on[0];
};

// Brand new, rules agreed to: two ticks, and the next step is finding a partner.
assert.deepEqual(states({}), ["done", "done", "now", "later", "later"]);
assert.equal(list({}).done, 2);
assert.equal(list({}).finished, false);
assert.equal(now({}).key, "partner");
assert.deepEqual(now({}).actions!.map((a) => a.href), ["/request/new", "/browse"]);

// Rules not agreed to yet: that comes first.
assert.equal(now({ agreed: false }).key, "part");
assert.equal(now({ agreed: false }).actions![0].href, "/consent");
assert.equal(list({ agreed: false }).done, 1);

// Posted a request: invite people who fit.
assert.deepEqual(states({ openRequests: 1 }), ["done", "done", "done", "now", "later"]);
assert.equal(now({ openRequests: 1 }).actions![0].href, "/requests");
assert.match(now({ openRequests: 1 }).body!, /^Invite a few people/);
// Already invited someone: say it is waiting.
assert.match(now({ openRequests: 1, invitesSent: 2 }).body!, /^Waiting for a reply/);

// Every free time on the request has passed, so nobody can book it, whatever
// else is going on with it. Say so, and go straight to adding new times.
const stale = { openRequests: 1, staleRequests: 1, staleRequestId: "r1" };
assert.equal(now(stale).key, "book");
assert.match(now(stale).body!, /^Your free times have all passed/);
assert.deepEqual(now(stale).actions!.map((a) => [a.label, a.href]), [["Add new times", "/request/r1/edit"]]);
assert.match(now({ ...stale, invitesSent: 2 }).body!, /^Your free times have all passed/); // the invitees can't book either
assert.equal(now({ ...stale, staleRequestId: null }).actions![0].href, "/requests");
// One of two requests still has a time ahead: the usual advice.
assert.match(now({ openRequests: 2, staleRequests: 1, staleRequestId: "r1" }).body!, /^Invite a few people/);
// Someone waiting for an answer still comes first.
assert.match(now({ ...stale, invitedBy: ["Daniel K."] }).body!, /^Daniel K\. invited you/);
assert.equal(list(stale).covers, null);

// Raised a hand instead: waiting for an answer, and can raise another.
assert.equal(now({ handsRaised: 1 }).key, "book");
assert.match(now({ handsRaised: 1 }).body!, /^Waiting for an answer to your raised hand/);
assert.equal(now({ handsRaised: 1 }).actions![0].href, "/browse");

// Someone is waiting for this person: that beats everything else, by name.
const invited = now({ openRequests: 1, invitedBy: ["Daniel K."] });
assert.match(invited.body!, /^Daniel K\. invited you/);
assert.equal(invited.actions![0].href, "/mocks?tab=invitations");
assert.equal(invited.actions![0].main, true);
assert.equal(invited.actions![1].href, "/requests"); // their own request is one tap away too
assert.equal(now({ invitedBy: ["Daniel K."] }).actions!.length, 1); // no request of their own: nothing to see there
assert.match(now({ openRequests: 1, handsFrom: ["Priya S."] }).body!, /^Priya S\. raised a hand on your request/);
assert.match(now({ invitedBy: [null] }).body!, /^A peer invited you/);
assert.match(now({ invitedBy: ["A"], handsFrom: ["B", "C"], openRequests: 1 }).body!, /^3 people are waiting for your answer/);
// Being invited counts as having found a partner, even with no request.
assert.deepEqual(states({ invitedBy: ["Daniel K."] }), ["done", "done", "done", "now", "later"]);

// The times of a booked mock changed: pick a new one.
assert.match(now({ toReconfirm: 1 }).body!, /^A time changed/);
assert.equal(now({ toReconfirm: 1 }).actions![0].href, "/mocks?tab=upcoming");
assert.deepEqual(states({ toReconfirm: 1 }), ["done", "done", "done", "now", "later"]);

// Booked: the last step, with when, who and the way to the mock.
const booked = { next: { id: "m1", who: "Daniel K.", when: "Fri, Dec 18, 6:30 – 8:00 PM" } };
assert.deepEqual(states(booked), ["done", "done", "done", "done", "now"]);
assert.equal(list(booked).done, 4);
assert.match(now(booked).body!, /^With Daniel K\. on Fri, Dec 18, 6:30 – 8:00 PM\. /);
assert.equal(now(booked).actions![0].href, "/sessions/m1");
assert.match(now({ next: { id: "m1", who: null, when: "Fri" } }).body!, /^With your partner on Fri\. /);

// Done, scorecard still to write (even if another mock is already booked).
const owed = { ...booked, owed: { id: "m0", who: "Priya S." } };
assert.match(now(owed).body!, /^Tell Priya S\. how it went/);
assert.equal(now(owed).actions![0].href, "/sessions/m0");
assert.equal(list(owed).done, 4);

// A step can un-tick: the request expired, or the mock was cancelled. The list
// names the real next step again.
assert.equal(now({ openRequests: 0 }).key, "partner");
assert.equal(now({ openRequests: 1, next: null }).key, "book");

// First scorecard written: finished, nothing is "next".
const end = list({ finished: 1 });
assert.equal(end.finished, true);
assert.equal(end.done, 5);
assert.ok(end.steps.every((s: Step) => s.state === "done"));

// What the next step already names. Home leaves exactly that out of "Needs you",
// and nothing else, so nothing that is waiting can go missing.
const covers = (f: object) => list(f).covers;
assert.equal(covers({}), null);
assert.equal(covers({ openRequests: 1 }), null);
assert.equal(covers({ invitedBy: ["A"] }), "answers");
assert.equal(covers({ handsFrom: ["B"], invitedBy: ["A"] }), "answers");
assert.equal(covers({ toReconfirm: 1 }), "reconfirm");
assert.equal(covers({ invitedBy: ["A"], toReconfirm: 1 }), "answers"); // the reconfirmation still has to be listed
assert.equal(covers(owed), "scorecard");
// A mock is booked and someone else is waiting for an answer: the list talks
// about the mock, so the invitation must stay in "Needs you".
assert.equal(covers({ ...booked, invitedBy: ["A"] }), null);
// Rules not agreed to yet: the list talks about that, not about the invitation.
assert.equal(covers({ agreed: false, invitedBy: ["A"] }), null);
assert.equal(covers({ finished: 1 }), null);

// Only the next step talks; the others are just their title.
for (const f of [{}, { openRequests: 1 }, booked, owed]) {
  for (const s of list(f).steps as Step[]) {
    assert.equal(!!s.body, s.state === "now");
    assert.equal(!!s.actions, s.state === "now");
  }
  assert.equal(now(f).actions!.filter((a) => a.main).length, 1, "one main button");
}

// Names can end in an initial ("Daniel K."): never two periods in a row.
for (const f of [booked, owed, { invitedBy: ["Daniel K."] }, { openRequests: 1, handsFrom: ["Priya S."] }]) {
  assert.doesNotMatch(now(f).body!, /\.\./);
}

console.log("first-mock checks passed");
