import { NextResponse } from "next/server";
import { createClient as createSessionClient } from "@/utils/supabase/server";
import { createClient as createTokenClient } from "@supabase/supabase-js";

// Google redirects back here with a one-time `code`. We exchange it for a real
// session (which sets the auth cookies), then claim this account's learner row.
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createSessionClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.session) {
      // Claim-on-sign-in: link this account to its pre-seeded learner row by
      // email (set auth_user_id on the unclaimed, email-matching row).
      //
      // IMPORTANT: we run the UPDATE with a client that EXPLICITLY carries the
      // user's just-issued access token. Reusing the session client right after
      // the exchange can still send the anon token for data requests (the new
      // token hasn't propagated to the data layer yet), which makes RLS evaluate
      // the claim as the `anon` role -> auth.uid()/email are null -> 0 rows and
      // no error. Passing the token directly removes that race. This is still
      // the USER's session — NOT the service-role key — so the RLS claim policy
      // is what authorizes it. Claiming is idempotent (later sign-ins: 0 rows).
      const { user, access_token } = data.session;

      const asUser = createTokenClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
        {
          global: { headers: { Authorization: `Bearer ${access_token}` } },
          auth: { persistSession: false, autoRefreshToken: false },
        },
      );

      if (user.email) {
        const { data: claimed, error: claimError } = await asUser
          .from("learner")
          .update({ auth_user_id: user.id })
          .eq("email", user.email)
          .is("auth_user_id", null)
          .select("id");

        if (claimError) {
          console.error(
            `[claim] update error for ${user.email}: ${claimError.message}`,
          );
        } else {
          console.log(
            `[claim] rows claimed: ${claimed?.length ?? 0} for ${user.email}`,
          );
        }
      }

      return NextResponse.redirect(`${origin}/dashboard`);
    }
  }

  // Something went wrong (no code, or exchange failed) — send them home.
  return NextResponse.redirect(`${origin}/?error=auth`);
}
