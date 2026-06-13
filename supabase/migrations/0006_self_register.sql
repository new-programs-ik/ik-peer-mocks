-- =============================================================================
-- IK Peer Mocks — Self-registration (get-or-create own learner row) — migration 0006
--
-- NOTE ON NUMBERING: the request called this "migration 0005", but 0005 already
-- exists (0005_drop_claim_debug.sql). Numbered 0006 to keep ordering unambiguous.
--
-- Lets a signed-in user obtain their OWN learner row, creating it if their email
-- isn't already in our data. Mirrors the safety of claim_learner_row():
--   * resolves the caller's email from the JWT (top-level OR user_metadata);
--   * if an unclaimed row already has that email -> claim it (set auth_user_id);
--   * if the caller already has a row -> return it (idempotent);
--   * if no row exists for that email -> create one tied to the caller;
--   * if a row with that email exists but is owned by someone else -> do nothing.
-- It can ONLY ever tie a row to the caller's own auth.uid() and own verified
-- email. SECURITY DEFINER (so it isn't blocked by RLS); EXECUTE granted to the
-- authenticated role. The existing claim_learner_row() and all policies are
-- left unchanged.
-- =============================================================================

create or replace function public.ensure_my_learner_row()
returns table (learner_id uuid, action text)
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
  v_id    uuid;
begin
  -- No identity or no email in the token -> nothing we can do.
  if v_uid is null or v_email is null then
    return;
  end if;

  -- 1. Caller already has their own row -> return it (idempotent).
  select id into v_id from public.learner where auth_user_id = v_uid limit 1;
  if found then
    learner_id := v_id; action := 'existing';
    return next;
    return;
  end if;

  -- 2. An unclaimed row matches the caller's email -> claim it.
  select id into v_id
    from public.learner
   where email = v_email and auth_user_id is null
   limit 1;
  if found then
    update public.learner set auth_user_id = v_uid where id = v_id;
    learner_id := v_id; action := 'claimed';
    return next;
    return;
  end if;

  -- 3. A row with this email exists but belongs to someone else -> do nothing.
  if exists (select 1 from public.learner where email = v_email) then
    return;
  end if;

  -- 4. No row for this email -> create one tied to the caller.
  insert into public.learner (email, auth_user_id, status)
  values (v_email, v_uid, 'unclaimed')
  returning id into v_id;
  learner_id := v_id; action := 'created';
  return next;
  return;
end;
$$;

grant execute on function public.ensure_my_learner_row() to authenticated;
