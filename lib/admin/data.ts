// SERVER-ONLY admin reads. Uses the service-role client to read across all
// learners for MONITORING — but every caller is a page/action already behind the
// requireAdmin gate, so this is never reachable by a non-admin. Admins see REAL
// identities (the deliberate, logged exception to the anonymity display rule);
// the displayNameFor anonymisation for non-admins elsewhere is untouched.

import { createAdminClient } from "@/lib/supabase/admin";
import { isValidDomain } from "@/lib/domains";
import { isFlaggedPartner } from "@/lib/partner-quality";

type Admin = ReturnType<typeof createAdminClient>;

export type Tier = "Excellent" | "Good" | "Mixed" | "Low" | "New";

// True row count via a COUNT query (head: true → no rows fetched, just the
// count). Uses "*" so it works on every table regardless of its PK column name
// (e.g. reliability is keyed by learner_id, with no "id" column).
async function countWhere(
  admin: Admin,
  table: string,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  build: (q: any) => any,
): Promise<number> {
  const base = admin.from(table).select("*", { count: "exact", head: true });
  const { count } = await build(base);
  return count ?? 0;
}

async function namesByIds(
  admin: Admin,
  ids: string[],
): Promise<Map<string, { full_name: string | null; email: string | null }>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const map = new Map<string, { full_name: string | null; email: string | null }>();
  if (unique.length === 0) return map;
  const { data } = await admin.from("learner").select("id, full_name, email").in("id", unique);
  for (const r of (data as Array<{ id: string; full_name: string | null; email: string | null }> | null) ?? []) {
    map.set(r.id, { full_name: r.full_name, email: r.email });
  }
  return map;
}

export type DashboardData = {
  learners: { total: number; named: number; anonymous: number; none: number };
  requests: { open: number; closed: number; expired: number };
  sessions: { scheduled: number; completed: number; cancelled: number; no_show: number };
  pending: { invitations: number; handraises: number };
  feedback: { total: number };
  reliability: Record<Tier, number>;
  disputes: number;
};

export async function getDashboardData(): Promise<DashboardData> {
  const admin = createAdminClient();
  const now = new Date().toISOString();

  // Every headline number is a TRUE COUNT query (count: exact, head: true) — not
  // the length of a row fetch, which PostgREST silently caps at 1000. Derived
  // buckets (named, open, New tier) are computed from these counts.
  const [
    learnerTotal,
    learnerAnon,
    learnerNone,
    reqTotal,
    reqOpenStatus,
    reqExpired,
    relExcellent,
    relGood,
    relMixed,
    relLow,
    scheduled,
    completed,
    cancelled,
    no_show,
    invitations,
    handraises,
    feedbackTotal,
    disputes,
  ] = await Promise.all([
    countWhere(admin, "learner", (q) => q),
    countWhere(admin, "learner", (q) => q.eq("participation_mode", "anonymous")),
    countWhere(admin, "learner", (q) => q.eq("participation_mode", "none")),
    countWhere(admin, "request", (q) => q),
    countWhere(admin, "request", (q) => q.eq("status", "open")),
    countWhere(admin, "request", (q) => q.eq("status", "open").lt("expires_at", now)),
    countWhere(admin, "reliability", (q) => q.eq("tier", "Excellent")),
    countWhere(admin, "reliability", (q) => q.eq("tier", "Good")),
    countWhere(admin, "reliability", (q) => q.eq("tier", "Mixed")),
    countWhere(admin, "reliability", (q) => q.eq("tier", "Low")),
    countWhere(admin, "session", (q) => q.eq("status", "scheduled")),
    countWhere(admin, "session", (q) => q.eq("status", "completed")),
    countWhere(admin, "session", (q) => q.eq("status", "cancelled")),
    countWhere(admin, "session", (q) => q.eq("status", "no_show")),
    countWhere(admin, "invitation", (q) => q.eq("status", "pending").eq("origin", "requester_invite")),
    countWhere(admin, "invitation", (q) => q.eq("status", "pending").eq("origin", "volunteer_handraise")),
    countWhere(admin, "feedback", (q) => q),
    countWhere(admin, "session", (q) => q.eq("outcome_disputed", true)),
  ]);

  // named = everyone who isn't anonymous or 'none' (covers 'named' + null).
  const learnerCounts = {
    total: learnerTotal,
    named: learnerTotal - learnerAnon - learnerNone,
    anonymous: learnerAnon,
    none: learnerNone,
  };

  // open status splits into still-open vs expired by expires_at; closed = the rest.
  const reqCounts = {
    open: reqOpenStatus - reqExpired,
    closed: reqTotal - reqOpenStatus,
    expired: reqExpired,
  };

  // Learners with no reliability row (or tier null/'New') all fall into "New".
  const reliability: Record<Tier, number> = {
    Excellent: relExcellent,
    Good: relGood,
    Mixed: relMixed,
    Low: relLow,
    New: learnerTotal - (relExcellent + relGood + relMixed + relLow),
  };

  return {
    learners: learnerCounts,
    requests: reqCounts,
    sessions: { scheduled, completed, cancelled, no_show },
    pending: { invitations, handraises },
    feedback: { total: feedbackTotal },
    reliability,
    disputes,
  };
}

export type ActivitySession = {
  id: string;
  status: string;
  start_time: string;
  topic: string | null;
  requester: string | null;
  partner: string | null;
};
export type ActivityRequest = { id: string; topic: string | null; status: string | null; created_at: string; requester: string | null };
export type ActivitySignup = { id: string; full_name: string | null; email: string | null; created_at: string; status: string | null };

export async function getRecentActivity(): Promise<{
  sessions: ActivitySession[];
  requests: ActivityRequest[];
  signups: ActivitySignup[];
}> {
  const admin = createAdminClient();
  const [{ data: se }, { data: rq }, { data: su }] = await Promise.all([
    admin
      .from("session")
      .select("id, status, start_time, request_id, requester_learner_id, partner_learner_id, created_at")
      .order("created_at", { ascending: false })
      .limit(12),
    admin
      .from("request")
      .select("id, topic, status, created_at, requester_id")
      .order("created_at", { ascending: false })
      .limit(12),
    admin
      .from("learner")
      .select("id, full_name, email, created_at, status")
      .order("created_at", { ascending: false })
      .limit(12),
  ]);

  const sessions = (se as Array<{ id: string; status: string; start_time: string; request_id: string; requester_learner_id: string; partner_learner_id: string }> | null) ?? [];
  const requests = (rq as Array<{ id: string; topic: string | null; status: string | null; created_at: string; requester_id: string }> | null) ?? [];

  const ids = [
    ...sessions.flatMap((s) => [s.requester_learner_id, s.partner_learner_id]),
    ...requests.map((r) => r.requester_id),
  ];
  const names = await namesByIds(admin, ids);
  const reqTopic = new Map(requests.map((r) => [r.id, r.topic]));

  return {
    sessions: sessions.map((s) => ({
      id: s.id,
      status: s.status,
      start_time: s.start_time,
      topic: reqTopic.get(s.request_id) ?? null,
      requester: names.get(s.requester_learner_id)?.full_name ?? null,
      partner: names.get(s.partner_learner_id)?.full_name ?? null,
    })),
    requests: requests.map((r) => ({
      id: r.id,
      topic: r.topic,
      status: r.status,
      created_at: r.created_at,
      requester: names.get(r.requester_id)?.full_name ?? null,
    })),
    signups: ((su as ActivitySignup[] | null) ?? []),
  };
}

export type ModerationRow = {
  id: string;
  surface: string;
  result: string;
  categories: unknown;
  input_excerpt: string | null;
  created_at: string;
  author: string | null;
};

export async function getModerationLog(limit = 50): Promise<ModerationRow[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("moderation_log")
    .select("id, surface, result, categories, input_excerpt, created_at, author_learner_id")
    .order("created_at", { ascending: false })
    .limit(limit);
  const rows = (data as Array<{ id: string; surface: string; result: string; categories: unknown; input_excerpt: string | null; created_at: string; author_learner_id: string | null }> | null) ?? [];
  const names = await namesByIds(admin, rows.map((r) => r.author_learner_id ?? "").filter(Boolean));
  return rows.map((r) => ({
    id: r.id,
    surface: r.surface,
    result: r.result,
    categories: r.categories,
    input_excerpt: r.input_excerpt,
    created_at: r.created_at,
    author: r.author_learner_id ? names.get(r.author_learner_id)?.full_name ?? null : null,
  }));
}

export type DirectoryRow = {
  id: string;
  full_name: string | null;
  email: string | null;
  role_domain: string | null;
  primary_domain: string | null;
  country: string | null;
  timezone: string | null;
  consent_status: string | null;
  participation_mode: string | null;
  is_admin: boolean;
  suspended: boolean;
  linkedin_url: string | null;
  pilot_partner: boolean;
  is_test_account: boolean;
  auth_user_id: string | null; // only used to show "joined" (signed in at least once)
  peer_cohort_id: string | null;
  tier: string | null;
  sessions: number;
};

export const DIRECTORY_PAGE_SIZE = 50;

export type DirectoryPage = {
  rows: DirectoryRow[];
  total: number; // true count across the FULL (filtered) set
  page: number; // 1-based
  pageSize: number;
  pageCount: number;
};

// Paginated, server-side-searched learner directory. Search (name/email) and the
// total count run against the WHOLE table; only one page of rows is fetched, so
// an admin can reach any learner without loading 3,000+ rows at once.
export async function listLearners(opts?: {
  q?: string;
  page?: number;
  pageSize?: number;
  domain?: string; // canonical domain: primary OR role domain matches
  pilotOnly?: boolean;
  cohortId?: string;
}): Promise<DirectoryPage> {
  const admin = createAdminClient();
  const pageSize = Math.min(Math.max(opts?.pageSize ?? DIRECTORY_PAGE_SIZE, 1), 200);
  const page = Math.max(opts?.page ?? 1, 1);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const term = (opts?.q ?? "").trim();

  // count: "exact" gives the true filtered total (for page math) even though we
  // fetch only this page's rows via .range().
  let query = admin
    .from("learner")
    .select(
      "id, full_name, email, role_domain, primary_domain, country, timezone, consent_status, participation_mode, is_admin, suspended, linkedin_url, pilot_partner, is_test_account, auth_user_id, peer_cohort_id",
      { count: "exact" },
    )
    .order("full_name", { ascending: true })
    .range(from, to);
  if (term) query = query.or(`full_name.ilike.%${term}%,email.ilike.%${term}%`);
  // Separate .or() groups are ANDed together by the API.
  if (opts?.domain && isValidDomain(opts.domain)) {
    query = query.or(`primary_domain.eq.${opts.domain},role_domain.eq.${opts.domain}`);
  }
  if (opts?.pilotOnly) query = query.eq("pilot_partner", true);
  if (opts?.cohortId) query = query.eq("peer_cohort_id", opts.cohortId);
  const { data, count } = await query;
  const rows = (data as Array<Omit<DirectoryRow, "tier" | "sessions">> | null) ?? [];
  const total = count ?? 0;

  // Reliability tier + completed-session count ONLY for this page's learners.
  const ids = rows.map((r) => r.id);
  const idList = ids.join(",");
  const [{ data: rel }, { data: sess }] =
    ids.length === 0
      ? [{ data: [] }, { data: [] }]
      : await Promise.all([
          admin.from("reliability").select("learner_id, tier").in("learner_id", ids),
          admin
            .from("session")
            .select("requester_learner_id, partner_learner_id")
            .eq("status", "completed")
            .or(`requester_learner_id.in.(${idList}),partner_learner_id.in.(${idList})`),
        ]);
  const tier = new Map((rel as Array<{ learner_id: string; tier: string | null }> | null ?? []).map((r) => [r.learner_id, r.tier]));
  const sessionCount = new Map<string, number>();
  for (const s of (sess as Array<{ requester_learner_id: string; partner_learner_id: string }> | null) ?? []) {
    sessionCount.set(s.requester_learner_id, (sessionCount.get(s.requester_learner_id) ?? 0) + 1);
    sessionCount.set(s.partner_learner_id, (sessionCount.get(s.partner_learner_id) ?? 0) + 1);
  }

  return {
    rows: rows.map((r) => ({
      ...r,
      tier: tier.get(r.id) ?? null,
      sessions: sessionCount.get(r.id) ?? 0,
    })),
    total,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export type LearnerDetail = {
  learner: Record<string, unknown> | null;
  reliability: Record<string, unknown> | null;
  requests: Array<{ id: string; topic: string | null; status: string | null; created_at: string }>;
  sessions: Array<{ id: string; status: string; start_time: string; other: string | null; topic: string | null }>;
  feedbackReceived: Array<{ id: string; rating: number | null; created_at: string; from: string | null }>;
  feedbackGiven: Array<{ id: string; rating: number | null; created_at: string; to: string | null }>;
  // Private partner checks ABOUT this learner (0029).
  partnerChecks: { useful: number; notUseful: number; reasons: Record<string, number>; dontMatchAgain: number };
};

export async function getLearnerDetail(id: string): Promise<LearnerDetail> {
  const admin = createAdminClient();
  const [{ data: learner }, { data: reliability }, { data: requests }, { data: sessions }, { data: fbRecv }, { data: fbGiven }, { data: checks }] =
    await Promise.all([
      admin.from("learner").select("*").eq("id", id).maybeSingle(),
      admin.from("reliability").select("*").eq("learner_id", id).maybeSingle(),
      admin.from("request").select("id, topic, status, created_at").eq("requester_id", id).order("created_at", { ascending: false }),
      admin
        .from("session")
        .select("id, status, start_time, request_id, requester_learner_id, partner_learner_id")
        .or(`requester_learner_id.eq.${id},partner_learner_id.eq.${id}`)
        .order("start_time", { ascending: false }),
      admin.from("feedback").select("id, rating, created_at, reviewer_learner_id").eq("recipient_learner_id", id).order("created_at", { ascending: false }),
      admin.from("feedback").select("id, rating, created_at, recipient_learner_id").eq("reviewer_learner_id", id).order("created_at", { ascending: false }),
      admin.from("partner_review").select("useful, reasons, dont_match_again").eq("partner_learner_id", id),
    ]);

  const partnerChecks: LearnerDetail["partnerChecks"] = { useful: 0, notUseful: 0, reasons: {}, dontMatchAgain: 0 };
  for (const c of (checks as Array<{ useful: boolean; reasons: string[] | null; dont_match_again: boolean }> | null) ?? []) {
    if (c.useful) partnerChecks.useful += 1;
    else partnerChecks.notUseful += 1;
    if (c.dont_match_again) partnerChecks.dontMatchAgain += 1;
    for (const r of c.reasons ?? []) partnerChecks.reasons[r] = (partnerChecks.reasons[r] ?? 0) + 1;
  }

  const srows = (sessions as Array<{ id: string; status: string; start_time: string; request_id: string; requester_learner_id: string; partner_learner_id: string }> | null) ?? [];
  const recv = (fbRecv as Array<{ id: string; rating: number | null; created_at: string; reviewer_learner_id: string }> | null) ?? [];
  const given = (fbGiven as Array<{ id: string; rating: number | null; created_at: string; recipient_learner_id: string }> | null) ?? [];

  const ids = [
    ...srows.flatMap((s) => [s.requester_learner_id, s.partner_learner_id]),
    ...recv.map((f) => f.reviewer_learner_id),
    ...given.map((f) => f.recipient_learner_id),
  ];
  const names = await namesByIds(admin, ids);
  const topics = new Map(
    ((requests as Array<{ id: string; topic: string | null }> | null) ?? []).map((r) => [r.id, r.topic]),
  );

  return {
    learner: (learner as Record<string, unknown> | null) ?? null,
    reliability: (reliability as Record<string, unknown> | null) ?? null,
    requests: ((requests as LearnerDetail["requests"] | null) ?? []),
    sessions: srows.map((s) => ({
      id: s.id,
      status: s.status,
      start_time: s.start_time,
      topic: topics.get(s.request_id) ?? null,
      other: names.get(s.requester_learner_id === id ? s.partner_learner_id : s.requester_learner_id)?.full_name ?? null,
    })),
    feedbackReceived: recv.map((f) => ({ id: f.id, rating: f.rating, created_at: f.created_at, from: names.get(f.reviewer_learner_id)?.full_name ?? null })),
    feedbackGiven: given.map((f) => ({ id: f.id, rating: f.rating, created_at: f.created_at, to: names.get(f.recipient_learner_id)?.full_name ?? null })),
    partnerChecks,
  };
}

export type PartnerOverview = {
  pilotByDomain: Array<{ domain: string; count: number }>;
  pilotTotal: number;
  checks: { total: number; notUseful: number };
  flagged: Array<{ id: string; name: string | null; useful: number; notUseful: number }>;
};

// Dashboard "Practice partners": pilot-partner coverage per domain + people
// flagged by repeated private "not useful" checks (lib/partner-quality.ts).
export async function getPartnerOverview(): Promise<PartnerOverview> {
  const admin = createAdminClient();
  const [{ data: pilots }, { data: checks }] = await Promise.all([
    admin.from("learner").select("id, primary_domain").eq("pilot_partner", true).is("deleted_at", null),
    admin.from("partner_review").select("partner_learner_id, useful"),
  ]);

  const byDomain = new Map<string, number>();
  for (const p of (pilots as Array<{ primary_domain: string | null }> | null) ?? []) {
    const k = p.primary_domain ?? "other";
    byDomain.set(k, (byDomain.get(k) ?? 0) + 1);
  }

  const tally = new Map<string, { useful: number; notUseful: number }>();
  let notUseful = 0;
  const rows = (checks as Array<{ partner_learner_id: string; useful: boolean }> | null) ?? [];
  for (const c of rows) {
    const t = tally.get(c.partner_learner_id) ?? { useful: 0, notUseful: 0 };
    if (c.useful) t.useful += 1;
    else {
      t.notUseful += 1;
      notUseful += 1;
    }
    tally.set(c.partner_learner_id, t);
  }
  const flaggedIds = [...tally.entries()].filter(([, t]) => isFlaggedPartner(t.useful, t.notUseful));
  const names = await namesByIds(admin, flaggedIds.map(([id]) => id));

  return {
    pilotByDomain: [...byDomain.entries()]
      .map(([domain, count]) => ({ domain, count }))
      .sort((a, b) => b.count - a.count),
    pilotTotal: (pilots ?? []).length,
    checks: { total: rows.length, notUseful },
    flagged: flaggedIds
      .map(([id, t]) => ({ id, name: names.get(id)?.full_name ?? null, ...t }))
      .sort((a, b) => b.notUseful - a.notUseful),
  };
}

export type DisputedSession = {
  id: string;
  topic: string | null;
  start_time: string;
  requester: { id: string; name: string | null };
  partner: { id: string; name: string | null };
};

export async function getDisputedSessions(): Promise<DisputedSession[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("session")
    .select("id, start_time, request_id, requester_learner_id, partner_learner_id")
    .eq("outcome_disputed", true)
    .order("start_time", { ascending: false });
  const rows = (data as Array<{ id: string; start_time: string; request_id: string; requester_learner_id: string; partner_learner_id: string }> | null) ?? [];
  if (rows.length === 0) return [];

  const names = await namesByIds(admin, rows.flatMap((r) => [r.requester_learner_id, r.partner_learner_id]));
  const { data: reqs } = await admin
    .from("request")
    .select("id, topic")
    .in("id", [...new Set(rows.map((r) => r.request_id))]);
  const topics = new Map(((reqs as Array<{ id: string; topic: string | null }> | null) ?? []).map((r) => [r.id, r.topic]));

  return rows.map((r) => ({
    id: r.id,
    topic: topics.get(r.request_id) ?? null,
    start_time: r.start_time,
    requester: { id: r.requester_learner_id, name: names.get(r.requester_learner_id)?.full_name ?? null },
    partner: { id: r.partner_learner_id, name: names.get(r.partner_learner_id)?.full_name ?? null },
  }));
}

export type AdminRow = { id: string; full_name: string | null; email: string | null; status: string | null };

export async function listAdmins(): Promise<AdminRow[]> {
  const admin = createAdminClient();
  const { data } = await admin
    .from("learner")
    .select("id, full_name, email, status")
    .eq("is_admin", true)
    .order("email", { ascending: true });
  return (data as AdminRow[] | null) ?? [];
}
