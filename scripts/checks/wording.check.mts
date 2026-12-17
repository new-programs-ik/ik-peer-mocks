import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// One name per thing. Scans the text learners read (quoted strings and text
// between tags, in the app, the emails and the calendar text) for words that
// were retired in favour of one name. Routes and code names are not text and
// are not checked. Design note: docs/superpowers/specs/2026-12-12-usability-pass-design.md
const ROOT = fileURLToPath(new URL("../..", import.meta.url));

const RETIRED: { re: RegExp; use: string }[] = [
  { re: /\bsessions?\b/i, use: '"mock"' },
  { re: /\bhand[- ]raises?\b/i, use: '"raised hand"' },
  { re: /\bwindows?\b/i, use: '"free time"' },
  { re: /\bslots?\b/i, use: '"free time" (or "time")' },
  { re: /\bavailability\b/i, use: '"free times"' },
  { re: /\brequesters?\b/i, use: 'their name, or "the person who posted it"' },
  { re: /\bpractis(e|es|ed|ing)\b/i, use: '"practice" (US spelling)' },
];

const SCAN = ["app", "components", "lib/email", "lib/calendar/sync.ts", "lib/home-data.ts", "lib/support.ts",
  "lib/tours.ts", "lib/first-mock.ts", "lib/home-labels.ts", "lib/product-feedback.ts",
  "lib/consent-redirect.ts", "lib/safe-action.ts", "lib/moderation-message.ts"];
// Staff screens keep their own wording.
const SKIP = /[\\/]admin[\\/]/;

function filesUnder(p: string, out: string[] = []): string[] {
  if (!existsSync(p)) return out;
  if (statSync(p).isDirectory()) for (const f of readdirSync(p)) filesUnder(join(p, f), out);
  else if (/\.(tsx|ts)$/.test(p) && !SKIP.test(p)) out.push(p);
  return out;
}

// Links and filled-in values are not prose: "${appUrl}/sessions/${id}" names a
// route, not the thing.
const prose = (s: string) =>
  s
    .replace(/\$\{[^}]*\}/g, " ")
    .replace(/\/[A-Za-z_][\w-]*/g, " ")
    .replace(/\s+/g, " ")
    .trim();

// The text a learner can read in one source file, with its line number.
function visibleText(source: string): { line: number; text: string }[] {
  // Blank out comments, keeping line numbers.
  const src = source
    .replace(/\r\n/g, "\n")
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/(^|[^:\\"'`])\/\/.*$/gm, (_m, a) => a);
  const lineOf = (i: number) => src.slice(0, i).split("\n").length;
  const out: { line: number; text: string }[] = [];
  let m: RegExpExecArray | null;

  // Quoted text with at least two words. Messages for the logs are not shown.
  const strRe = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g;
  while ((m = strRe.exec(src))) {
    const s = m[1] ?? m[2] ?? m[3] ?? "";
    if (!/[A-Za-z]{2,}\s+[A-Za-z]{2,}/.test(s)) continue;
    const before = src.slice(Math.max(0, m.index - 40), m.index);
    if (/console\.(error|warn|log|info)\(\s*$/.test(before) || /new Error\(\s*$/.test(before)) continue;
    out.push({ line: lineOf(m.index), text: prose(s) });
  }
  // Text between tags (skipping stretches of code that sit between ">" and "<").
  const jsxRe = />([^<>{}]*[A-Za-z][^<>{}]*)</g;
  while ((m = jsxRe.exec(src))) {
    const s = m[1];
    if (/=>|&&|\|\||===|!==|\bconst |\breturn |\bimport |\bexport |\bfunction |\bawait | = /.test(s)) continue;
    out.push({ line: lineOf(m.index), text: prose(s) });
  }
  return out.filter((x) => x.text.length > 0);
}

const problems: string[] = [];
let scanned = 0;
for (const entry of SCAN) {
  for (const file of filesUnder(join(ROOT, entry))) {
    scanned++;
    for (const { line, text } of visibleText(readFileSync(file, "utf8"))) {
      for (const { re, use } of RETIRED) {
        if (re.test(text)) {
          problems.push(`${relative(ROOT, file).replace(/\\/g, "/")}:${line}: "${text.slice(0, 110)}" -> say ${use}`);
        }
      }
    }
  }
}

assert.ok(scanned > 60, `expected to scan the app's screens, found only ${scanned} files`);

// A person's name can end in an initial ("Daniel K."), so no sentence may put a
// period right after one: "with Daniel K.." reads as a typo.
const NAME = /(other_name|inviter_name|volunteer_name|requester_name|peerName|otherName|partnerName|partner_name|\.who)\b/;
const afterName: string[] = [];
for (const entry of SCAN) {
  for (const file of filesUnder(join(ROOT, entry))) {
    const src = readFileSync(file, "utf8");
    for (const m of src.matchAll(/\$?\{([^{}]*)\}\./g)) {
      if (NAME.test(m[1])) afterName.push(`${relative(ROOT, file).replace(/\\/g, "/")}:${src.slice(0, m.index).split("\n").length}`);
    }
  }
}
assert.deepEqual(afterName, [], "a period right after a name: " + afterName.join(", "));
assert.equal(problems.length, 0, `\n${problems.length} place(s) use a retired word:\n` + problems.join("\n") + "\n");

// The checker itself: it must find a retired word in a sentence, and must not
// trip over code names.
const sample = visibleText(
  'const a = "Your session is booked"; const b = "session_id, slot_id"; supabase.from("session");\n' +
    "<p>Pick a new slot</p> // a session in a comment\n" +
    'console.error("could not load the session:", e);\n' +
    "const link = `View your mocks: ${appUrl}/sessions/${sessionId}`;",
).map((x) => x.text);
// A sentence and a line of screen text are read; a list of column names, a
// table name, a comment and a log message are not; a link leaves no words.
assert.deepEqual(sample, ["Your session is booked", "View your mocks: /", "Pick a new slot"]);
assert.ok(!RETIRED.some((r) => r.re.test("session_id, slot_id")), "code names are not prose");
assert.ok(!RETIRED.some((r) => r.re.test("View your mocks: /")), "a link is not prose");

console.log("wording checks passed");
