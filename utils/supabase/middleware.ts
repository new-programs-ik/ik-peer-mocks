import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Refreshes the Supabase auth session on each request and keeps the auth
// cookies in sync between the browser and the server. Called from proxy.ts
// (the Next.js 16 replacement for middleware).
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  // IMPORTANT: Do not run code between createServerClient and getClaims(). A
  // simple mistake here can make it hard to debug random sign-outs.
  // getClaims() refreshes an expired session (same as getUser) but checks the
  // sign-in token locally against the project's public signing key instead of
  // asking the Supabase auth server on every page view, which saved one
  // network round trip (~130ms, sometimes 400–800ms) per click. Pages that need
  // the user still call getUser() themselves.
  await supabase.auth.getClaims();

  return supabaseResponse;
}
