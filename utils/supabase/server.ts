import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

// Cookie-based Supabase client for Server Components, Route Handlers, and
// Server Actions. In Next.js the cookie store is async, so this helper is
// async too and must be awaited.
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // The `setAll` method was called from a Server Component. This can
            // be ignored if you have a proxy (middleware) refreshing sessions.
          }
        },
      },
    },
  );
}
