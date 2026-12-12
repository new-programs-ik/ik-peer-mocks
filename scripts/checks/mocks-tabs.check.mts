import assert from "node:assert/strict";

// Which tab My Mocks opens on, and which tab a mock's page leads back to
// (lib/mocks-tabs.ts).
const t = await import(new URL("../../lib/mocks-tabs.ts", import.meta.url).href);

const none = { invitations: 0, toAnswer: 0, upcoming: 0, scorecardsOwed: 0 };

// ---- The tab named in the link wins when it is one of ours -------------------
assert.equal(t.parseMocksTab("upcoming"), "upcoming");
assert.equal(t.parseMocksTab("past"), "past");
assert.equal(t.parseMocksTab("invitations"), "invitations");
assert.equal(t.parseMocksTab("nonsense"), null);
assert.equal(t.parseMocksTab(undefined), null);
assert.equal(t.parseMocksTab(""), null);

// ---- With no tab in the link: open where something is waiting ----------------
// Nothing anywhere: Invitations (its empty state says how to get started).
assert.equal(t.defaultMocksTab(none), "invitations");
// An invitation or a raised hand to answer comes first.
assert.equal(t.defaultMocksTab({ ...none, invitations: 1, toAnswer: 2, upcoming: 3, scorecardsOwed: 1 }), "invitations");
// Then a booked mock that needs an answer (reconfirm, or a proposed new time).
assert.equal(t.defaultMocksTab({ ...none, toAnswer: 1, upcoming: 1, scorecardsOwed: 2 }), "upcoming");
// Then a scorecard still to write.
assert.equal(t.defaultMocksTab({ ...none, upcoming: 2, scorecardsOwed: 1 }), "past");
// Nothing to do, but mocks are booked: show them (this used to open on an
// empty Invitations tab).
assert.equal(t.defaultMocksTab({ ...none, upcoming: 1 }), "upcoming");

// ---- "Back to My Mocks" from a mock's page -----------------------------------
assert.equal(t.tabForMockStatus("scheduled"), "upcoming");
assert.equal(t.tabForMockStatus("needs_reconfirmation"), "upcoming");
// A finished or cancelled mock is listed under Past (the link used to lead to
// Upcoming, where that mock is not).
assert.equal(t.tabForMockStatus("completed"), "past");
assert.equal(t.tabForMockStatus("cancelled"), "past");
assert.equal(t.tabForMockStatus("no_show"), "past");
assert.equal(t.tabForMockStatus(null), "upcoming");
assert.equal(t.tabForMockStatus(undefined), "upcoming");

console.log("mocks-tabs checks passed");
