// "Send feedback": what a member tells the IK team about the app itself (an
// idea, something wrong, something they like). Not a scorecard: that one is
// about a partner. Pure rules shared by the form, the server action and the
// admin page; no imports, so node-run checks can load this file
// (scripts/checks/product-feedback.check.mts).
// Design note: docs/superpowers/specs/2026-12-17-send-feedback-design.md

export const FEEDBACK_KINDS = ["idea", "problem", "praise"] as const;
export type FeedbackKind = (typeof FEEDBACK_KINDS)[number];

export const KIND_LABEL: Record<FeedbackKind, string> = {
  idea: "An idea",
  problem: "Something's wrong",
  praise: "Something I like",
};

export const RATINGS = [1, 2, 3, 4, 5] as const;
export const MESSAGE_MAX = 2000;
// Messages one person may send in any 24 hours.
export const DAILY_LIMIT = 10;
const PAGE_MAX = 200;

// The buttons that open the form ask for it with this event; the form sits once
// in the app frame (components/feedback/feedback-dialog.tsx).
export const FEEDBACK_OPEN_EVENT = "ikpm:send-feedback";

export type FeedbackInput = {
  rating?: unknown;
  // One or more of FEEDBACK_KINDS: a message can be about several things.
  kinds?: unknown;
  message?: unknown;
  page?: unknown;
  contactOk?: unknown;
};

export type CleanFeedback = {
  rating: number;
  kinds: FeedbackKind[];
  message: string;
  page: string | null;
  contactOk: boolean;
};

export type FeedbackProblem = "rating" | "kinds" | "message" | "too_long";

export function isFeedbackKind(v: unknown): v is FeedbackKind {
  return typeof v === "string" && (FEEDBACK_KINDS as readonly string[]).includes(v);
}

// The types ticked, each once and in the form's order; null if none, or if
// anything else came along.
function cleanKinds(v: unknown): FeedbackKind[] | null {
  if (!Array.isArray(v) || v.length === 0 || !v.every(isFeedbackKind)) return null;
  return FEEDBACK_KINDS.filter((k) => v.includes(k));
}

// "An idea, Something's wrong": the types of one message, for the email and the
// admin list.
export function kindsLabel(kinds: FeedbackKind[]): string {
  return kinds.map((k) => KIND_LABEL[k]).join(", ");
}

function cleanMessage(v: unknown): string {
  return typeof v === "string" ? v.replace(/\r\n?/g, "\n").trim() : "";
}

// The page they were on: a path on this site, without the query string or the
// #part. Anything else is not kept.
function cleanPage(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const path = v.split(/[?#]/)[0];
  if (path.length > PAGE_MAX || !/^\/(?!\/)[A-Za-z0-9/_.-]*$/.test(path)) return null;
  return path;
}

// Every problem with what the form holds, in the order the form asks.
export function feedbackProblems(input: FeedbackInput): FeedbackProblem[] {
  const out: FeedbackProblem[] = [];
  const r = input.rating;
  if (typeof r !== "number" || !Number.isInteger(r) || r < 1 || r > 5) out.push("rating");
  if (!cleanKinds(input.kinds)) out.push("kinds");
  const message = cleanMessage(input.message);
  if (!message) out.push("message");
  else if (message.length > MESSAGE_MAX) out.push("too_long");
  return out;
}

// What gets saved, or the first problem (the server's answer).
export function cleanFeedback(
  input: FeedbackInput,
): { ok: true; feedback: CleanFeedback } | { ok: false; reason: FeedbackProblem } {
  const problems = feedbackProblems(input);
  if (problems.length > 0) return { ok: false, reason: problems[0] };
  return {
    ok: true,
    feedback: {
      rating: input.rating as number,
      kinds: cleanKinds(input.kinds) as FeedbackKind[],
      message: cleanMessage(input.message),
      page: cleanPage(input.page),
      contactOk: input.contactOk === true,
    },
  };
}

// A page's name as the menu says it, for the email and the admin list.
const PAGE_NAMES: [RegExp, string][] = [
  [/^\/home$/, "Home"],
  [/^\/requests$/, "My Requests"],
  [/^\/request\/new$/, "Post a request"],
  [/^\/request\/[^/]+\/edit$/, "Edit a request"],
  [/^\/browse$/, "Browse"],
  [/^\/mocks$/, "My Mocks"],
  [/^\/sessions\/[^/]+$/, "A mock's page"],
  [/^\/settings$/, "Settings"],
  [/^\/help$/, "Help"],
  [/^\/onboarding$/, "Profile"],
  [/^\/code-of-conduct$/, "Code of Conduct"],
];

export function pageLabel(page: string | null): string {
  if (page) for (const [re, name] of PAGE_NAMES) if (re.test(page)) return name;
  return "Another page";
}

// How many, the average rating (one decimal) and how many of each type. A
// message about two things counts under both, so the types can add up to more
// than the number of messages.
export function summarizeFeedback(rows: { rating: number; kinds: FeedbackKind[] }[]): {
  count: number;
  average: number | null;
  byKind: Record<FeedbackKind, number>;
} {
  const byKind: Record<FeedbackKind, number> = { idea: 0, problem: 0, praise: 0 };
  let total = 0;
  for (const r of rows) {
    for (const k of r.kinds) byKind[k] += 1;
    total += r.rating;
  }
  return {
    count: rows.length,
    average: rows.length ? Math.round((total / rows.length) * 10) / 10 : null,
    byKind,
  };
}
