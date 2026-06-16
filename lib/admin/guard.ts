import { notFound } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

export type AdminContext = {
  learnerId: string;
  email: string | null;
  fullName: string | null;
};

// Resolves the signed-in user's OWN learner row (own-row RLS) and checks the
// is_admin flag on it. Returns null for anyone who isn't a confirmed admin. The
// caller can only ever read their OWN row, so this leaks nothing.
export async function getAdminContext(): Promise<AdminContext | null> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data } = await supabase
    .from("learner")
    .select("id, email, full_name, is_admin")
    .limit(1);
  const row = data?.[0] as
    | { id: string; email: string | null; full_name: string | null; is_admin: boolean | null }
    | undefined;
  if (!row || row.is_admin !== true) return null;
  return { learnerId: row.id, email: row.email, fullName: row.full_name };
}

// Hard gate for admin ROUTES/LAYOUTS: a non-admin (or signed-out) caller gets a
// 404 — the admin area never reveals it exists. Use at the top of the admin
// layout (covers every admin page) and any admin server action.
export async function requireAdmin(): Promise<AdminContext> {
  const ctx = await getAdminContext();
  if (!ctx) notFound();
  return ctx;
}

// Soft gate for admin SERVER ACTIONS that should return a typed forbidden result
// rather than throwing a 404 render.
export async function requireAdminAction(): Promise<
  { ok: true; ctx: AdminContext } | { ok: false }
> {
  const ctx = await getAdminContext();
  if (!ctx) return { ok: false };
  return { ok: true, ctx };
}
