import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// SERVER-ONLY service-role client (bypasses RLS). Never import into client code.
// Used for server-side reads the user can't do under RLS — e.g. looking up the
// OTHER participant's email to send a transactional notification.
export function createAdminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing Supabase admin env (NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY).",
    );
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
