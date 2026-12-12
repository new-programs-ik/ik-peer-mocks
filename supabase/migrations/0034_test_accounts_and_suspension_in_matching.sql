-- 0034_test_accounts_and_suspension_in_matching.sql
--
-- 1) Test accounts. learner.is_test_account marks staff and test accounts.
--    They live in a sandbox: a test account only ever sees, and is seen by,
--    other test accounts (suggestions, Browse, invitations, raised hands).
--    Ordinary learners never see them, and a test can never reach a real
--    learner. Admin-only flag: learners cannot change it, because it is not in
--    the list of self-editable columns from 0030.
--
-- 2) Suspension. A suspended learner could not act, but others could still
--    find them: their requests stayed on Browse, hands could be raised on
--    them, and they could be invited. Those three paths now skip them. People
--    who have left, switched to 'none' or declined consent can no longer be
--    invited by a direct call either.
--
-- Function bodies are otherwise unchanged from the live definitions. The same
-- two rules are applied to suggestions in lib/matching (pool.ts and
-- eligibility.ts); keep them in sync.

alter table public.learner
  add column if not exists is_test_account boolean not null default false;

comment on column public.learner.is_test_account is
  'Staff/test account: only ever sees, and is seen by, other test accounts. Set by admins.';

create or replace function public.get_open_board()
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_caller  uuid := (select id from learner where auth_user_id = auth.uid());
  v_country text;
  v_test    boolean;
begin
  if v_caller is null then return '[]'::jsonb; end if;
  select country, is_test_account into v_country, v_test from learner where id = v_caller;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'request_id', r.id,
        'topic', r.topic,
        'role_domain', r.role_domain,
        'level', r.level,
        'interview_types', r.interview_types,
        'description', r.description,
        'requester_name', case when rl.participation_mode = 'anonymous' then 'IK Learner' else rl.full_name end,
        'already_pending', exists (
          select 1 from invitation i
          where i.request_id = r.id
            and (i.inviter_learner_id = v_caller or i.invitee_learner_id = v_caller)
            and i.status in ('pending', 'accepted')
        ),
        'previously_declined', exists (
          select 1 from invitation i
          where i.request_id = r.id and i.invitee_learner_id = v_caller and i.status = 'declined'
        ),
        'slots', coalesce((
          select jsonb_agg(
            jsonb_build_object('id', s.id, 'start_time', s.start_time, 'end_time', s.end_time)
            order by s.start_time
          )
          from slot s
          where s.request_id = r.id and s.status = 'open' and s.start_time > now()
        ), '[]'::jsonb)
      )
      order by r.created_at desc
    )
    from request r
    join learner rl on rl.id = r.requester_id
    where r.status = 'open'
      and r.requester_id <> v_caller
      and rl.deleted_at is null
      -- Suspended owners are hidden; test accounts and ordinary learners never mix.
      and coalesce(rl.suspended, false) = false
      and rl.is_test_account = v_test
      and rl.participation_mode in ('named', 'anonymous')
      and rl.consent_status <> 'declined'
      and (r.expires_at is null or r.expires_at > now())
      and (r.cross_country_ok = true or rl.country is not distinct from v_country)
      and (select count(*) from session se where se.request_id = r.id and se.status = 'scheduled') < r.max_sessions
      and exists (select 1 from slot s where s.request_id = r.id and s.status = 'open' and s.start_time > now())
  ), '[]'::jsonb);
end; $function$;

create or replace function public.create_invitation(p_request_id uuid, p_invitee_learner_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_req    request%rowtype;
  v_count  integer;
  v_inv_id uuid;
begin
  if v_caller is null then
    return jsonb_build_object('ok', false, 'reason', 'no_learner');
  end if;

  select * into v_req from request where id = p_request_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'request_not_found');
  end if;
  if v_req.requester_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_owner');
  end if;
  if v_req.status <> 'open' then
    return jsonb_build_object('ok', false, 'reason', 'request_not_open');
  end if;
  if p_invitee_learner_id = v_caller then
    return jsonb_build_object('ok', false, 'reason', 'cannot_invite_self');
  end if;
  if not exists (select 1 from learner where id = p_invitee_learner_id) then
    return jsonb_build_object('ok', false, 'reason', 'invitee_not_found');
  end if;

  -- The invitee must still be taking part, and be in the same group as the
  -- caller (test accounts only ever meet other test accounts).
  if exists (
    select 1 from learner l
    where l.id = p_invitee_learner_id
      and (l.deleted_at is not null
           or coalesce(l.suspended, false)
           or coalesce(l.participation_mode, '') not in ('named', 'anonymous')
           or l.consent_status = 'declined'
           or l.is_test_account is distinct from (select is_test_account from learner where id = v_caller))
  ) then
    return jsonb_build_object('ok', false, 'reason', 'not_available');
  end if;

  select count(*) into v_count
    from session where request_id = p_request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then
    return jsonb_build_object('ok', false, 'reason', 'request_full');
  end if;

  -- Active invite already exists.
  if exists (
    select 1 from invitation
    where request_id = p_request_id
      and invitee_learner_id = p_invitee_learner_id
      and status in ('pending', 'accepted')
  ) then
    return jsonb_build_object('ok', false, 'reason', 'already_invited');
  end if;

  -- Decline is final: don't re-invite for the same request.
  if exists (
    select 1 from invitation
    where request_id = p_request_id
      and invitee_learner_id = p_invitee_learner_id
      and status = 'declined'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'previously_declined');
  end if;

  insert into invitation (request_id, inviter_learner_id, invitee_learner_id, status)
  values (p_request_id, v_caller, p_invitee_learner_id, 'pending')
  returning id into v_inv_id;

  return jsonb_build_object('ok', true, 'invitation_id', v_inv_id);
end;
$function$;

create or replace function public.raise_hand(p_request_id uuid, p_slot_id uuid, p_start timestamp with time zone)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_req request%rowtype; v_country text; v_req_country text; v_slot slot%rowtype;
  v_count integer; v_inv_id uuid;
begin
  if v_caller is null then return jsonb_build_object('ok', false, 'reason', 'no_learner'); end if;
  select * into v_req from request where id = p_request_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'request_not_found'); end if;
  if v_req.status <> 'open' then return jsonb_build_object('ok', false, 'reason', 'request_not_open'); end if;
  if v_req.requester_id = v_caller then return jsonb_build_object('ok', false, 'reason', 'own_request'); end if;

  -- The owner must still be taking part, and be in the same group as the
  -- caller (test accounts only ever meet other test accounts).
  if exists (
    select 1 from learner o
    where o.id = v_req.requester_id
      and (o.deleted_at is not null
           or coalesce(o.suspended, false)
           or o.is_test_account is distinct from (select is_test_account from learner where id = v_caller))
  ) then
    return jsonb_build_object('ok', false, 'reason', 'request_not_open');
  end if;

  select country into v_country from learner where id = v_caller;
  select country into v_req_country from learner where id = v_req.requester_id;
  if not v_req.cross_country_ok and (v_country is distinct from v_req_country) then
    return jsonb_build_object('ok', false, 'reason', 'cross_country');
  end if;

  select * into v_slot from slot where id = p_slot_id and request_id = p_request_id;
  if not found or v_slot.status <> 'open' then return jsonb_build_object('ok', false, 'reason', 'slot_unavailable'); end if;
  if p_start <= now() then return jsonb_build_object('ok', false, 'reason', 'slot_in_past'); end if;
  if p_start < v_slot.start_time or (p_start + interval '90 minutes') > v_slot.end_time then
    return jsonb_build_object('ok', false, 'reason', 'invalid_start');
  end if;

  select count(*) into v_count from session where request_id = p_request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then return jsonb_build_object('ok', false, 'reason', 'request_full'); end if;

  if exists (
    select 1 from invitation where request_id = p_request_id
      and (inviter_learner_id = v_caller or invitee_learner_id = v_caller)
      and status in ('pending', 'accepted')
  ) then return jsonb_build_object('ok', false, 'reason', 'already_pending'); end if;
  if exists (
    select 1 from invitation where request_id = p_request_id and invitee_learner_id = v_caller and status = 'declined'
  ) then return jsonb_build_object('ok', false, 'reason', 'previously_declined'); end if;

  insert into invitation (request_id, inviter_learner_id, invitee_learner_id, status, origin, proposed_slot_id, proposed_start)
  values (p_request_id, v_caller, v_req.requester_id, 'pending', 'volunteer_handraise', p_slot_id, p_start)
  returning id into v_inv_id;
  return jsonb_build_object('ok', true, 'invitation_id', v_inv_id);
end; $function$;

-- Access (see the rule in 0032): signed-in members and the service role only.
revoke execute on function public.get_open_board() from public, anon;
revoke execute on function public.create_invitation(uuid, uuid) from public, anon;
revoke execute on function public.raise_hand(uuid, uuid, timestamp with time zone) from public, anon;
grant execute on function public.get_open_board() to authenticated, service_role;
grant execute on function public.create_invitation(uuid, uuid) to authenticated, service_role;
grant execute on function public.raise_hand(uuid, uuid, timestamp with time zone) to authenticated, service_role;
