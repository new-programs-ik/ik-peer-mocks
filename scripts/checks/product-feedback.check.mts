import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// "Send feedback": members tell the IK team what to improve, or what they like.
// Design note: docs/superpowers/specs/2026-12-17-send-feedback-design.md
const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const read = (p: string) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

const f = await import(new URL("../../lib/product-feedback.ts", import.meta.url).href);
const t = await import(new URL("../../lib/email/templates.ts", import.meta.url).href);

// ---- The three types and the limits --------------------------------------------
assert.deepEqual([...f.FEEDBACK_KINDS], ["idea", "problem", "praise"]);
assert.equal(f.KIND_LABEL.idea, "An idea");
assert.equal(f.KIND_LABEL.problem, "Something's wrong");
assert.equal(f.KIND_LABEL.praise, "Something I like");
assert.equal(f.MESSAGE_MAX, 2000);
assert.equal(f.DAILY_LIMIT, 10);

// ---- Cleaning what the form sends -----------------------------------------------
const good = { rating: 4, kinds: ["problem", "idea", "idea"], message: "  Add a dark mode \r\nfor the calendar  ", page: "/requests?tab=x#top", contactOk: true };
const ok = f.cleanFeedback(good);
assert.equal(ok.ok, true);
assert.deepEqual(ok.feedback, {
  rating: 4,
  kinds: ["idea", "problem"], // each once, in the form's order
  message: "Add a dark mode \nfor the calendar", // trimmed, one kind of line break
  page: "/requests", // the path only: no query string, no #part
  contactOk: true,
});

// The rating is a whole number from 1 to 5.
for (const rating of [0, 6, 3.5, "4", null, undefined, Number.NaN]) {
  assert.deepEqual(f.cleanFeedback({ ...good, rating }), { ok: false, reason: "rating" }, `rating ${String(rating)}`);
}
// A message can be about several things: one or more of the three types.
for (const kinds of [[], ["bug"], ["idea", "bug"], ["IDEA"], "idea", null, undefined]) {
  assert.deepEqual(f.cleanFeedback({ ...good, kinds }), { ok: false, reason: "kinds" }, `kinds ${JSON.stringify(kinds)}`);
}
assert.deepEqual(f.cleanFeedback({ ...good, kinds: ["praise", "problem", "idea"] }).feedback.kinds, ["idea", "problem", "praise"]);
assert.deepEqual(f.cleanFeedback({ ...good, kinds: ["praise"] }).feedback.kinds, ["praise"]);
// Named together for the email subject and the admin list.
assert.equal(f.kindsLabel(["idea", "problem"]), "An idea, Something's wrong");
assert.equal(f.kindsLabel(["praise"]), "Something I like");
// Some words, and not more than 2,000 characters.
for (const message of ["", "    \n  ", null, 42]) {
  assert.deepEqual(f.cleanFeedback({ ...good, message }), { ok: false, reason: "message" }, `message ${String(message)}`);
}
assert.deepEqual(f.cleanFeedback({ ...good, message: "x".repeat(2001) }), { ok: false, reason: "too_long" });
assert.equal(f.cleanFeedback({ ...good, message: "x".repeat(2000) }).ok, true);
assert.equal(f.cleanFeedback({ ...good, message: `  ${"x".repeat(2000)}  ` }).ok, true, "spaces around it don't count");

// Only "yes" when the box was really ticked.
assert.equal(f.cleanFeedback({ ...good, contactOk: "yes" }).feedback.contactOk, false);
assert.equal(f.cleanFeedback({ ...good, contactOk: undefined }).feedback.contactOk, false);

// The page is a path on this site, or nothing.
const pageOf = (page: unknown) => f.cleanFeedback({ ...good, page }).feedback.page;
assert.equal(pageOf("/sessions/0b2f-11aa"), "/sessions/0b2f-11aa");
assert.equal(pageOf("/home"), "/home");
for (const page of ["https://evil.example/x", "//evil.example", "/a<b>", "home", "", null, 7, `/${"a".repeat(200)}`]) {
  assert.equal(pageOf(page), null, `page ${String(page)}`);
}

// Every problem at once, in the order the form asks (for marking each field).
assert.deepEqual(f.feedbackProblems({}), ["rating", "kinds", "message"]);
assert.deepEqual(f.feedbackProblems({ rating: 2, kinds: ["praise"], message: "y".repeat(2001) }), ["too_long"]);
assert.deepEqual(f.feedbackProblems(good), []);

// ---- Page names, for the email and the admin list -------------------------------
const names: [string | null, string][] = [
  ["/home", "Home"],
  ["/requests", "My Requests"],
  ["/request/new", "Post a request"],
  ["/request/0b2f-11aa/edit", "Edit a request"],
  ["/browse", "Browse"],
  ["/mocks", "My Mocks"],
  ["/sessions/0b2f-11aa", "A mock's page"],
  ["/settings", "Settings"],
  ["/help", "Help"],
  ["/onboarding", "Profile"],
  ["/code-of-conduct", "Code of Conduct"],
  ["/somewhere-new", "Another page"],
  [null, "Another page"],
];
for (const [path, name] of names) assert.equal(f.pageLabel(path), name, String(path));

// ---- The summary at the top of Admin -> Feedback --------------------------------
assert.deepEqual(f.summarizeFeedback([]), { count: 0, average: null, byKind: { idea: 0, problem: 0, praise: 0 } });
assert.deepEqual(
  f.summarizeFeedback([
    { rating: 5, kinds: ["praise"] },
    { rating: 4, kinds: ["idea"] },
    { rating: 4, kinds: ["idea", "praise"] },
    { rating: 2, kinds: ["idea", "problem"] },
  ]),
  // 15 / 4 = 3.75 -> one decimal. A message with two types counts under both.
  { count: 4, average: 3.8, byKind: { idea: 3, problem: 1, praise: 2 } },
);

// ---- The email to the IK team ----------------------------------------------------
const base = {
  kindsLabel: "Something's wrong",
  rating: 2,
  pageLabel: "My Requests",
  page: "/requests",
  message: "The button <b>vanished</b>\nafter I posted.",
  contact: null,
  isTest: false,
  adminUrl: "https://x.app/admin/feedback",
};
const quiet = t.productFeedbackAlert(base);
assert.equal(quiet.subject, "Feedback: Something's wrong · 2/5 · My Requests");
assert.ok(quiet.html.includes("&lt;b&gt;vanished&lt;/b&gt;"), "their words are escaped");
assert.ok(!quiet.html.includes("<b>vanished"), "no markup from them gets through");
assert.ok(quiet.html.includes("vanished&lt;/b&gt;<br>after"), "line breaks kept");
assert.ok(quiet.text.includes("The button <b>vanished</b>\nafter I posted."), "the text version is as written");
for (const body of [quiet.html, quiet.text]) {
  assert.ok(body.includes("https://x.app/admin/feedback"), "links to the admin page");
  assert.ok(!body.includes("@"), "no address unless they said we may contact them");
}
assert.ok(quiet.html.includes("background:#1A6FD1"), "the button is IK blue");

const reachable = t.productFeedbackAlert({ ...base, contact: { name: "Asha", email: "asha@example.com" } });
for (const body of [reachable.html, reachable.text]) {
  assert.ok(body.includes("asha@example.com"), "their address, when they said yes");
  assert.ok(body.includes("Asha"));
}
const fromTest = t.productFeedbackAlert({ ...base, isTest: true });
assert.equal(fromTest.subject, "[Test account] Feedback: Something's wrong · 2/5 · My Requests");

// ---- The table: closed to the API ------------------------------------------------
const MIGRATION = "supabase/migrations/0036_product_feedback.sql";
assert.ok(existsSync(join(ROOT, MIGRATION)), `${MIGRATION} exists`);
const sql = read(MIGRATION).replace(/--.*$/gm, "").toLowerCase();
assert.match(sql, /create table if not exists public\.product_feedback/);
assert.match(sql, /alter table public\.product_feedback enable row level security/);
assert.match(sql, /revoke all on table public\.product_feedback from public, anon, authenticated/);
assert.doesNotMatch(sql, /create policy/, "no policy: members never read or write it directly");
assert.doesNotMatch(sql, /grant [^;]* to [^;]*\b(anon|authenticated)\b/, "nothing granted to signed-out or signed-in callers");
assert.match(sql, /check \(rating between 1 and 5\)/);
assert.match(sql, /kinds\s+text\[\] not null/);
assert.match(sql, /cardinality\(kinds\) between 1 and 3/);
assert.match(sql, /kinds <@ array\['idea', 'problem', 'praise'\]::text\[\]/);
assert.match(sql, /char_length\(message\) <= 2000/);

// ---- The server side ----------------------------------------------------------------
const action = read("app/feedback/actions.ts");
assert.match(action, /^"use server";/);
assert.match(action, /cleanFeedback\(/, "checks what the form sent");
const limitAt = action.indexOf(">= DAILY_LIMIT");
assert.ok(limitAt > -1 && limitAt < action.indexOf("saveFeedback("), "the daily limit is checked before saving");
assert.match(action, /after\(async \(\) => \{[\s\S]*sendEmail\(\{ to: SUPPORT_EMAIL/, "the alert goes after the reply, to the support address");
// A "use server" file exports actions anyone signed in can call: nothing that
// deletes or lists feedback may live there.
assert.doesNotMatch(action, /export async function (erase|list)/);

const store = read("lib/product-feedback-store.ts");
assert.match(store, /export async function eraseFeedbackOf\(/);
assert.match(store, /from\("product_feedback"\)\s*\.delete\(\)\s*\.eq\("learner_id"/);
// "Erase everything" takes their feedback too, whoever starts it.
assert.match(read("app/settings/actions.ts"), /eraseFeedbackOf\(/, "self-service erase");
assert.match(read("app/admin/actions.ts"), /eraseFeedbackOf\(/, "admin erase");

// ---- Where members find it -----------------------------------------------------------
const shell = read("components/nav/app-shell.tsx");
assert.match(shell, /<FeedbackDialog\b/, "the form sits once in the app frame");
assert.match(shell, /<SendFeedbackButton variant="row"/, "a row in the sidebar");
assert.match(read("app/help/page.tsx"), /<SendFeedbackButton\b/, "Help (phones have no sidebar)");
assert.match(read("app/settings/page.tsx"), /<SendFeedbackButton\b/, "Settings");
assert.match(read("app/home/first-mock-list.tsx"), /<SendFeedbackButton\b/, "after the first mock");

// ---- Where the IK team reads it ----------------------------------------------------------
assert.match(read("app/admin/admin-nav.tsx"), /href: "\/admin\/feedback"/);
assert.match(read("lib/admin/audit.ts"), /\| "view_feedback"/);
assert.match(read("app/admin/feedback/page.tsx"), /logAdmin\(ctx\.learnerId, "view_feedback"[,)]/, "reading it is logged");

console.log("product-feedback checks passed");
