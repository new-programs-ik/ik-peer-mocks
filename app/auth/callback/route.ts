import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

// Google redirects back here with a one-time `code`. We exchange it for a
// real session (which sets the auth cookies), then send the user to their
// dashboard.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      // Claim-on-sign-in: link this account to its pre-seeded learner row by
      // email. Runs under the USER's session (not the service-role key) and is
      // permitted by the "learner_claim_unclaimed" RLS policy. It's idempotent:
      // on later sign-ins the row is already claimed, so this matches 0 rows.
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user?.email) {
        await supabase
          .from("learner")
          .update({ auth_user_id: user.id })
          .eq("email", user.email)
          .is("auth_user_id", null);
      }
      return NextResponse.redirect(`${origin}/dashboard`);
    }
  }

  // Something went wrong (no code, or exchange failed) — send them home.
  return NextResponse.redirect(`${origin}/?error=auth`);
}
