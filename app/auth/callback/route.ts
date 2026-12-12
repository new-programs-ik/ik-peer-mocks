import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/server";
import { safeNextPath } from "@/lib/safe-next";

// Single return point for BOTH sign-in methods:
//   * Google OAuth and same-device magic links arrive with `?code=` (PKCE) ->
//     exchangeCodeForSession.
//   * Magic links using a token_hash template arrive with `?token_hash=&type=`
//     -> verifyOtp (works cross-device).
// Either way we establish the session, then send the user to /home, which runs
// the EXISTING resolve-or-create-and-route setup (identical for both methods).
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  // Where to land after sign-in (defaults to /home, which does the bootstrap).
  // Only a path on this site: the link must not be usable to send people elsewhere.
  const next = safeNextPath(searchParams.get("next"), "/home");

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
    console.error("[auth] exchangeCodeForSession failed:", error.message);
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(`${origin}${next}`);
    console.error("[auth] verifyOtp failed:", error.message);
  }

  // No code/token, or verification failed — send them back to sign in.
  return NextResponse.redirect(`${origin}/?error=auth`);
}
