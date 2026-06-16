-- =============================================================================
-- IK Peer Mocks — Robust sign-in resolve-or-create (migration 0023)
--
-- NOTE ON NUMBERING: "next number" — 0022 already exists, so this is 0023.
--
-- FIXES: a brand-new user (email not in our data) hit "We couldn't set up your
-- profile" instead of being onboarded. Root causes:
--   1. The email was resolved ONLY from JWT claims (auth.jwt()->>'email' /
--      user_metadata). When Google's token didn't expose it there, the email
--      came back NULL and the function returned NO row -> the app's error screen.
--   2. Matching was case-sensitive while imported emails are lowercased, so a
--      different-case email never matched an existing row, and a "belongs to
--      someone else" branch could bail out with no row instead of creating one.
--
-- This rewrites both helpers to:
--   * resolve the caller's email AUTHORITATIVELY from auth.users (always set for
--     a signed-in user), falling back to JWT claims; normalize it (lower+trim);
--   * match an existing learner row CASE-INSENSITIVELY on a trimmed email;
--   * ALWAYS create a fresh row when none exists ("email not found" is no longer
--     an error — it's the create-and-onboard path);
--   * be race-safe: rely on the existing UNIQUE(auth_user_id) (and UNIQUE(email))
--     constraints — on a concurrent create the unique_violation is caught and the
--     now-existing row is re-read/claimed instead of erroring.
--
-- No NEW uniqueness guard is required: learner.auth_user_id is already UNIQUE
-- (0001) — that's the linking key that makes creation idempotent per account —
-- and learner.email is UNIQUE (0002). Signatures are unchanged, so no app change
-- is needed for the RPC calls. Created rows use the normal new-learner defaults
-- (status 'unclaimed'; consent_status 'pending'; participation_mode 'named';
-- matchability defaults from 0022), so after onboarding + consent they are
-- matchable like anyone else. SECURITY DEFINER; only ever acts on the caller's
-- own auth.uid() and own verified email.
-- =============================================================================

-- Caller's normalized (lower+trim) email — auth.users first, then JWT claims.
create or replace function public._caller_email()
returns text
language plpgsql security definer set search_path = public, auth
as $$
declare v_email text;
begin
  if auth.uid() is null then return null; end if;
  select lower(trim(coalesce(
    (select email from auth.users where id = auth.uid()),
    auth.jwt() ->> 'email',
    auth.jwt() -> 'user_metadata' ->> 'email'
  ))) into v_email;
  if v_email = '' then return null; end if;
  return v_email;
end; $$;

-- ---- Claim-on-sign-in: link an unclaimed imported row by email (idempotent) --
create or replace function public.claim_learner_row()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text := public._caller_email();
  v_id    uuid;
  v_count integer := 0;
begin
  if v_uid is null or v_email is null then return 0; end if;

  -- Already linked -> nothing to do.
  if exists (select 1 from public.learner where auth_user_id = v_uid) then
    return 0;
  end if;

  -- Claim the oldest unclaimed row whose (trimmed, lowercased) email matches.
  select id into v_id
    from public.learner
   where auth_user_id is null and lower(trim(email)) = v_email
   order by created_at
   limit 1;
  if found then
    update public.learner set auth_user_id = v_uid where id = v_id;
    v_count := 1;
  end if;
  return v_count;
end; $$;
grant execute on function public.claim_learner_row() to authenticated;

-- ---- Resolve-or-create the caller's own learner row -------------------------
create or replace function public.ensure_my_learner_row()
returns table (learner_id uuid, action text)
language plpgsql security definer set search_path = public, auth
as $$
declare
  v_uid   uuid := auth.uid();
  v_email text := public._caller_email();
  v_name  text := coalesce(
    auth.jwt() -> 'user_metadata' ->> 'full_name',
    auth.jwt() -> 'user_metadata' ->> 'name',
    auth.jwt() ->> 'name'
  );
  v_id    uuid;
begin
  -- No identity / no verified email at all -> genuinely can't proceed.
  if v_uid is null or v_email is null then return; end if;

  -- 1. Caller already has their own row -> return it (idempotent).
  select id into v_id from public.learner where auth_user_id = v_uid limit 1;
  if found then
    learner_id := v_id; action := 'existing'; return next; return;
  end if;

  -- 2. An unclaimed row matches the caller's email (case-insensitive) -> claim.
  select id into v_id
    from public.learner
   where auth_user_id is null and lower(trim(email)) = v_email
   order by created_at
   limit 1;
  if found then
    update public.learner set auth_user_id = v_uid where id = v_id;
    learner_id := v_id; action := 'claimed'; return next; return;
  end if;

  -- 3. No row for this email -> CREATE one tied to the caller (new-learner
  --    defaults). Race-safe: a concurrent create trips a UNIQUE constraint, which
  --    we catch and resolve by re-reading the now-existing row.
  begin
    insert into public.learner (email, auth_user_id, full_name, status)
    values (v_email, v_uid, nullif(trim(coalesce(v_name, '')), ''), 'unclaimed')
    returning id into v_id;
    learner_id := v_id; action := 'created'; return next; return;
  exception when unique_violation then
    select id into v_id from public.learner where auth_user_id = v_uid limit 1;
    if found then
      learner_id := v_id; action := 'existing'; return next; return;
    end if;
    select id into v_id
      from public.learner
     where auth_user_id is null and lower(trim(email)) = v_email
     order by created_at
     limit 1;
    if found then
      update public.learner set auth_user_id = v_uid where id = v_id;
      learner_id := v_id; action := 'claimed'; return next; return;
    end if;
    -- Could not resolve (e.g. the email is owned by a different account) -> empty.
    return;
  end;
end; $$;
grant execute on function public.ensure_my_learner_row() to authenticated;
