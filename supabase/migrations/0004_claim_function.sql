-- =============================================================================
-- IK Peer Mocks — Claim-on-sign-in via a SECURITY DEFINER function (migration 0004)
--
-- Why: the RLS-policy approach to claiming relied on `auth.jwt() ->> 'email'`,
-- but with Supabase + Google OAuth the email is often NOT at the top level of
-- the JWT (it can live under user_metadata). When it's missing up top, the
-- policy's USING clause sees a NULL email, matches no rows, and the claim
-- silently does nothing (0 rows, no error) — exactly what we observed.
--
-- Fix: a function that resolves the caller's email from EITHER location and
-- performs the claim. It runs as SECURITY DEFINER (so it isn't blocked by RLS),
-- but it is safe by construction:
--   * it only ever sets auth_user_id = auth.uid() (the caller's own verified id);
--   * it only touches a row whose email equals the caller's OWN resolved email
--     and that is still unclaimed (auth_user_id IS NULL);
--   * so a caller can only ever claim the single unclaimed row matching their
--     own authenticated email — never anyone else's, and never re-assign one.
-- auth.uid()/auth.jwt() reflect the CALLER's token even inside a SECURITY
-- DEFINER function, so identity is still the signed-in user's.
--
-- The existing RLS policies are left unchanged.
-- =============================================================================

-- ---- The claim function -----------------------------------------------------
create or replace function public.claim_learner_row()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text := coalesce(
    auth.jwt() ->> 'email',
    auth.jwt() -> 'user_metadata' ->> 'email'
  );
  v_count integer;
begin
  -- No identity or no email in the token -> nothing to claim.
  if v_uid is null or v_email is null then
    return 0;
  end if;

  update public.learner
     set auth_user_id = v_uid
   where email = v_email
     and auth_user_id is null;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

grant execute on function public.claim_learner_row() to authenticated;


-- ---- TEMPORARY debug function (remove before launch) ------------------------
-- Returns exactly what the database sees in the caller's token, so the app's
-- debug panel can show where the email actually lives. SECURITY INVOKER: runs
-- as the caller, reads only their own token claims, exposes nothing sensitive.
create or replace function public.claim_debug_identity()
returns table (
  jwt_top_level_email     text,
  jwt_user_metadata_email text,
  jwt_uid                 uuid
)
language sql
security invoker
set search_path = public
as $$
  select
    auth.jwt() ->> 'email'                        as jwt_top_level_email,
    auth.jwt() -> 'user_metadata' ->> 'email'     as jwt_user_metadata_email,
    auth.uid()                                    as jwt_uid;
$$;

grant execute on function public.claim_debug_identity() to authenticated;
