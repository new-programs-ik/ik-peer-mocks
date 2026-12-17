import type { createClient } from "@/utils/supabase/server";
import { average, weekLabels, weekStreak, weeklyCounts } from "./training-stats";
import { countToAnswer, readMockProposals } from "./mock-proposals";
import { canStillBeBooked, holdsPlace } from "./request-life";

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export type UpcomingSession = {
  session_id: string;
  topic: string | null;
  start_time: string;
  end_time: string;
  meet_link: string | null;
  other_name: string | null;
};
type PendingInvitation = { invitation_id: string; inviter_name: string | null; topic: string | null };
type IncomingHandraise = { invitation_id: string; volunteer_name: string | null; topic: string | null };
type ReconfirmItem = { session_id: string; other_name: string | null; topic: string | null };
type CompletedRow = {
  session_id: string;
  topic: string | null;
  end_time: string;
  status: string;
  other_name: string | null;
  i_left_feedback: boolean;
};

// The single most important thing for this user right now (priority order).
export type NextAction =
  | { kind: "join"; session: UpcomingSession; minutesUntil: number }
  | { kind: "invitation"; count: number; label: string }
  | { kind: "reconfirm"; count: number }
  | { kind: "feedback"; count: number; sessionId: string }
  | { kind: "find_partner" };

export type HomeData = {
  // A piece of the learner id: whose "hidden on this device" notes apply.
  who: string;
  firstName: string | null;
  consentNeeded: boolean;
  isFirstRun: boolean;
  tz: string;
  // Server time when this was read — seeds the client countdown so the first
  // paint matches the server render.
  serverNow: number;
  // The very next booked mock (any time ahead), for the hero countdown.
  nextSession: UpcomingSession | null;
  nextAction: NextAction;
  attention: {
    invitations: number;
    handraises: number;
    reconfirms: number;
    // New times a partner proposed for a booked mock, waiting for an answer.
    newTimes: number;
    feedbackOwed: CompletedRow[];
  };
  upcoming: UpcomingSession[];
  progress: {
    completedTotal: number;
    completedThisMonth: number;
    recentRating: number | null;
    avgRating: number | null; // mean of ratings received, one decimal
    ratingCount: number;
    reliabilityTier: string | null;
    weekStreak: number; // consecutive weeks with ≥1 completed mock
    weeklyCounts: number[]; // completed mocks per week, last 7 weeks, oldest first
    weekLabels: string[]; // matching labels ("Nov 2" … "This wk")
  };
  discovery: { openRequests: number };
  // For the "Your first mock" checklist: what is waiting on other people, and
  // who is waiting for an answer.
  waiting: {
    openRequests: number; // my own requests, open and not expired
    staleRequests: number; // of those, how many nobody can book any more (all free times passed)
    staleRequestId: string | null;
    invitesSent: number;
    handsRaised: number;
    invitedBy: (string | null)[];
    handsFrom: (string | null)[];
  };
  scorecardsWritten: number; // finished mocks with my scorecard
};

const SOON_MINUTES = 30;

function minutesUntil(iso: string): number {
  return Math.round((new Date(iso).getTime() - Date.now()) / 60000);
}

// One consolidated, read-only fetch for the Home launchpad. Reuses the existing
// SECURITY DEFINER reads + own-row tables (all RLS-scoped to the caller).
export async function getHomeData(supabase: ServerClient): Promise<HomeData | null> {
  const { data: learners } = await supabase
    .from("learner")
    .select("id, full_name, status, consent_status, participation_mode, timezone");
  const me = learners?.[0] as
    | {
        id: string;
        full_name: string | null;
        status: string | null;
        consent_status: string | null;
        participation_mode: string | null;
        timezone: string | null;
      }
    | undefined;
  if (!me) return null;

  const [
    sessRes,
    invRes,
    hrRes,
    reconRes,
    compRes,
    relRes,
    fbRes,
    reqCountRes,
    boardRes,
    proposals,
    myOpenRes,
    sentRes,
  ] = await Promise.all([
    supabase.rpc("get_my_sessions"),
    supabase.rpc("get_my_pending_invitations"),
    supabase.rpc("get_my_incoming_handraises"),
    supabase.rpc("get_my_reconfirm_sessions"),
    supabase.rpc("get_my_completed_sessions"),
    supabase.from("reliability").select("tier, completed_count").eq("learner_id", me.id).maybeSingle(),
    supabase
      .from("feedback")
      .select("rating, created_at")
      .eq("recipient_learner_id", me.id)
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("request").select("id", { count: "exact", head: true }).eq("requester_id", me.id),
    supabase.rpc("get_open_board"),
    readMockProposals(supabase, me.id),
    supabase
      .from("request")
      .select("id, status, expires_at, slot(status, end_time)")
      .eq("requester_id", me.id)
      .eq("status", "open"),
    supabase.from("invitation").select("origin").eq("inviter_learner_id", me.id).eq("status", "pending"),
  ]);

  const upcomingAll = ((sessRes.data as UpcomingSession[] | null) ?? [])
    .filter((s) => new Date(s.end_time).getTime() > Date.now())
    .sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());
  const invitations = (invRes.data as PendingInvitation[] | null) ?? [];
  const handraises = (hrRes.data as IncomingHandraise[] | null) ?? [];
  const reconfirms = (reconRes.data as ReconfirmItem[] | null) ?? [];
  const completed = (compRes.data as CompletedRow[] | null) ?? [];
  const board = Array.isArray(boardRes.data) ? boardRes.data : [];

  const feedbackOwed = completed.filter((c) => c.status === "completed" && !c.i_left_feedback);

  // Progress (real data only).
  const completedDone = completed.filter((c) => c.status === "completed");
  const now = new Date();
  const completedThisMonth = completedDone.filter((c) => {
    const d = new Date(c.end_time);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  }).length;
  const rel = relRes.data as { tier: string | null; completed_count: number | null } | null;
  const completedTotal = rel?.completed_count ?? completedDone.length;
  const ratings = (Array.isArray(fbRes.data) ? fbRes.data : [])
    .map((r) => r.rating as number | null)
    .filter((r): r is number => typeof r === "number");
  const recentRating = ratings[0] ?? null;
  const tz = me.timezone || "UTC";
  const nowMs = Date.now();
  const doneEnds = completedDone.map((c) => c.end_time);

  // Next action priority.
  const imminent = upcomingAll.find((s) => {
    const m = minutesUntil(s.start_time);
    return m <= SOON_MINUTES; // starting within 30 min or already in progress
  });
  let nextAction: NextAction;
  if (imminent) {
    nextAction = { kind: "join", session: imminent, minutesUntil: minutesUntil(imminent.start_time) };
  } else if (invitations.length + handraises.length > 0) {
    const count = invitations.length + handraises.length;
    const label =
      invitations.length > 0
        ? `${invitations[0].inviter_name ?? "A peer"} invited you${invitations[0].topic ? ` to practice “${invitations[0].topic}”` : ""}`
        : `${handraises[0].volunteer_name ?? "A peer"} raised a hand on your request`;
    nextAction = { kind: "invitation", count, label };
  } else if (reconfirms.length > 0) {
    nextAction = { kind: "reconfirm", count: reconfirms.length };
  } else if (feedbackOwed.length > 0) {
    nextAction = { kind: "feedback", count: feedbackOwed.length, sessionId: feedbackOwed[0].session_id };
  } else {
    nextAction = { kind: "find_partner" };
  }

  type OwnOpen = {
    id: string;
    status: string | null;
    expires_at: string | null;
    slot: { status: string | null; end_time: string }[] | null;
  };
  const myLive = ((myOpenRes.data as OwnOpen[] | null) ?? []).filter((r) => holdsPlace(r, nowMs));
  const myStale = myLive.filter((r) => !canStillBeBooked(r.slot ?? [], nowMs));
  const sent = (sentRes.data as { origin: string | null }[] | null) ?? [];

  const requestCount = reqCountRes.count ?? 0;
  const isFirstRun =
    requestCount === 0 &&
    upcomingAll.length === 0 &&
    completed.length === 0 &&
    invitations.length === 0 &&
    handraises.length === 0;

  return {
    who: me.id.slice(0, 8),
    firstName: me.full_name?.split(/\s+/)[0] ?? null,
    consentNeeded: !(
      me.consent_status === "agreed" &&
      (me.participation_mode === "named" || me.participation_mode === "anonymous")
    ),
    isFirstRun,
    tz,
    serverNow: nowMs,
    nextSession: upcomingAll[0] ?? null,
    nextAction,
    attention: {
      invitations: invitations.length,
      handraises: handraises.length,
      reconfirms: reconfirms.length,
      newTimes: countToAnswer(proposals),
      feedbackOwed,
    },
    upcoming: upcomingAll,
    progress: {
      completedTotal,
      completedThisMonth,
      recentRating,
      avgRating: average(ratings),
      ratingCount: ratings.length,
      reliabilityTier: rel?.tier ?? null,
      weekStreak: weekStreak(doneEnds, nowMs, tz),
      weeklyCounts: weeklyCounts(doneEnds, nowMs, tz, 7),
      weekLabels: weekLabels(nowMs, tz, 7),
    },
    discovery: { openRequests: board.length },
    waiting: {
      openRequests: myLive.length,
      staleRequests: myStale.length,
      staleRequestId: myStale[0]?.id ?? null,
      invitesSent: sent.filter((i) => i.origin === "requester_invite").length,
      handsRaised: sent.filter((i) => i.origin === "volunteer_handraise").length,
      invitedBy: invitations.map((i) => i.inviter_name),
      handsFrom: handraises.map((h) => h.volunteer_name),
    },
    scorecardsWritten: completedDone.filter((c) => c.i_left_feedback).length,
  };
}
