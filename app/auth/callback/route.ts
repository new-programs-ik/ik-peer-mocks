import { NextResponse } from "next/server";
import { createClient } from "@/utils/supabase/server";

// Google redirects back here with a one-time `code`. We exchange it for a real
// session (which sets the auth cookies), then send the user to their dashboard.
// (The claim-on-sign-in step currently runs in /dashboard while we debug it.)
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}/dashboard`);
    }
  }

  // Something went wrong (no code, or exchange failed) — send them home.
  return NextResponse.redirect(`${origin}/?error=auth`);
}
