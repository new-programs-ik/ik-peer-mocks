import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { ensureLearner } from "@/lib/account-setup";
import { JOIN_INTENT_COOKIE, buildJoinUrl, parseJoinIntent } from "@/lib/cohorts";

// Home sends a freshly signed-in user here when a join link was opened before
// sign-in (cookie set by JoinIntent). Joins, clears the cookie, then goes Home
// (or back to the join page to confirm a move between cohorts).
export async function GET(request: NextRequest) {
  const { origin } = new URL(request.url);
  const intent = parseJoinIntent(request.cookies.get(JOIN_INTENT_COOKIE)?.value);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/`);

  let dest = `${origin}/home`;
  if (intent) {
    const setup = await ensureLearner(supabase);
    if (setup.ok) {
      const { data } = await supabase.rpc("join_cohort", { p_code: intent.code, p_by: intent.by, p_move: false });
      const r = data as { ok: boolean; reason?: string } | null;
      if (r?.ok) dest = `${origin}/home?joined=1`;
      else if (r?.reason === "needs_move") dest = buildJoinUrl(origin, intent.code, intent.by);
    }
  }
  const res = NextResponse.redirect(dest);
  res.cookies.set(JOIN_INTENT_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
