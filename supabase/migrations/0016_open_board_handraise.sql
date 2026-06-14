-- =============================================================================
-- IK Peer Mocks — Open Requests board + raise-a-hand (migration 0016)
--
-- NOTE ON NUMBERING: "next number" — 0015 already exists, so this is 0016.
--
-- Adds the REVERSE invitation direction: a volunteer browses other people's open
-- requests and "raises a hand" by proposing one of the request's open slots ->
-- a reverse invitation (origin='volunteer_handraise', inviter=volunteer,
-- invitee=request owner, proposed_slot_id). The OWNER confirms that exact slot
-- (atomic booking, reusing all capacity/conflict logic) or declines.
--
-- Asymmetry: an OWNER declining a hand-raise is NOT final (the volunteer may
-- raise again while the request is open); an invitee/volunteer declining a
-- requester-invite stays final.
-- =============================================================================

alter table invitation add column proposed_slot_id uuid references slot (id);
alter table invitation
  add column origin text not null default 'requester_invite'
    constraint invitation_origin_chk check (origin in ('requester_invite', 'volunteer_handraise'));

-- RLS: the existing invitation_select_party (inviter OR invitee) covers both
-- parties of a hand-raise; the owner reads the proposed slot via slot_select_own
-- (it's their own request's slot). No new policies needed.

-- 1) raise_hand — volunteer proposes one of the request's open slots ----------
create or replace function public.raise_hand(p_request_id uuid, p_slot_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller   uuid := (select id from learner where auth_user_id = auth.uid());
  v_req      request%rowtype;
  v_country  text;
  v_req_country text;
  v_slot     slot%rowtype;
  v_count    integer;
  v_inv_id   uuid;
begin
  if v_caller is null then
    return jsonb_build_object('ok', false, 'reason', 'no_learner');
  end if;
  select * into v_req from request where id = p_request_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'request_not_found');
  end if;
  if v_req.status <> 'open' then
    return jsonb_build_object('ok', false, 'reason', 'request_not_open');
  end if;
  if v_req.requester_id = v_caller then
    return jsonb_build_object('ok', false, 'reason', 'own_request');
  end if;

  -- Cross-country eligibility.
  select country into v_country from learner where id = v_caller;
  select country into v_req_country from learner where id = v_req.requester_id;
  if not v_req.cross_country_ok and (v_country is distinct from v_req_country) then
    return jsonb_build_object('ok', false, 'reason', 'cross_country');
  end if;

  select * into v_slot from slot where id = p_slot_id and request_id = p_request_id;
  if not found or v_slot.status <> 'open' then
    return jsonb_build_object('ok', false, 'reason', 'slot_unavailable');
  end if;
  if v_slot.start_time <= now() then
    return jsonb_build_object('ok', false, 'reason', 'slot_in_past');
  end if;

  select count(*) into v_count from session where request_id = p_request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then
    return jsonb_build_object('ok', false, 'reason', 'request_full');
  end if;

  -- Already an active relationship (either direction) between this request and me.
  if exists (
    select 1 from invitation
    where request_id = p_request_id
      and (inviter_learner_id = v_caller or invitee_learner_id = v_caller)
      and status in ('pending', 'accepted')
  ) then
    return jsonb_build_object('ok', false, 'reason', 'already_pending');
  end if;

  -- Decline is final only when *I* (the volunteer) was the one who declined as
  -- invitee. An owner declining my earlier hand-raise (invitee = owner) does NOT
  -- block me.
  if exists (
    select 1 from invitation
    where request_id = p_request_id
      and invitee_learner_id = v_caller
      and status = 'declined'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'previously_declined');
  end if;

  insert into invitation (request_id, inviter_learner_id, invitee_learner_id, status, origin, proposed_slot_id)
  values (p_request_id, v_caller, v_req.requester_id, 'pending', 'volunteer_handraise', p_slot_id)
  returning id into v_inv_id;

  return jsonb_build_object('ok', true, 'invitation_id', v_inv_id);
end;
$$;
grant execute on function public.raise_hand(uuid, uuid) to authenticated;

-- 2) confirm_handraise — the OWNER confirms the volunteer's proposed slot -----
create or replace function public.confirm_handraise(p_invitation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_inv    invitation%rowtype;
  v_req    request%rowtype;
  v_slot   slot%rowtype;
  v_count  integer;
  v_session_id uuid;
begin
  if v_caller is null then
    return jsonb_build_object('ok', false, 'reason', 'no_learner');
  end if;

  select * into v_inv from invitation where id = p_invitation_id for update;
  if not found or v_inv.origin <> 'volunteer_handraise' then
    return jsonb_build_object('ok', false, 'reason', 'invitation_not_active');
  end if;
  if v_inv.invitee_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_owner');
  end if;
  if v_inv.status <> 'pending' then
    return jsonb_build_object('ok', false, 'reason', 'invitation_not_active');
  end if;

  select * into v_req from request where id = v_inv.request_id for update;

  select * into v_slot from slot where id = v_inv.proposed_slot_id for update;
  if not found or v_slot.status <> 'open' then
    return jsonb_build_object('ok', false, 'reason', 'slot_unavailable');
  end if;
  if v_slot.start_time <= now() then
    return jsonb_build_object('ok', false, 'reason', 'slot_in_past');
  end if;

  select count(*) into v_count from session where request_id = v_inv.request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then
    return jsonb_build_object('ok', false, 'reason', 'request_full');
  end if;

  -- No overlapping scheduled session for either the owner or the volunteer.
  if exists (
    select 1 from session s
    where s.status = 'scheduled'
      and (
        s.requester_learner_id in (v_req.requester_id, v_inv.inviter_learner_id)
        or s.partner_learner_id in (v_req.requester_id, v_inv.inviter_learner_id)
      )
      and s.start_time < v_slot.end_time
      and s.end_time > v_slot.start_time
  ) then
    return jsonb_build_object('ok', false, 'reason', 'time_conflict');
  end if;

  update slot set status = 'booked' where id = v_slot.id;
  insert into session (
    request_id, slot_id, requester_learner_id, partner_learner_id,
    start_time, end_time, status
  )
  values (
    v_inv.request_id, v_slot.id, v_req.requester_id, v_inv.inviter_learner_id,
    v_slot.start_time, v_slot.end_time, 'scheduled'
  )
  returning id into v_session_id;

  update invitation set status = 'accepted', responded_at = now() where id = v_inv.id;

  select count(*) into v_count from session where request_id = v_inv.request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then
    update request set status = 'closed' where id = v_inv.request_id;
    update slot set status = 'closed' where request_id = v_inv.request_id and status = 'open';
    update invitation set status = 'cancelled' where request_id = v_inv.request_id and status = 'pending';
  end if;

  return jsonb_build_object('ok', true, 'session_id', v_session_id);
end;
$$;
grant execute on function public.confirm_handraise(uuid) to authenticated;

-- 3) decline_handraise — owner declines (NOT final for the volunteer) ---------
create or replace function public.decline_handraise(p_invitation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_inv    invitation%rowtype;
begin
  if v_caller is null then
    return jsonb_build_object('ok', false, 'reason', 'no_learner');
  end if;
  select * into v_inv from invitation where id = p_invitation_id for update;
  if not found or v_inv.origin <> 'volunteer_handraise' then
    return jsonb_build_object('ok', false, 'reason', 'invitation_not_active');
  end if;
  if v_inv.invitee_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_owner');
  end if;
  if v_inv.status <> 'pending' then
    return jsonb_build_object('ok', false, 'reason', 'invitation_not_active');
  end if;

  -- Owner-decline: the volunteer (inviter) was NOT the invitee here, so the
  -- raise_hand previously_declined check (invitee = volunteer) won't block them.
  update invitation set status = 'declined', responded_at = now() where id = v_inv.id;
  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.decline_handraise(uuid) to authenticated;

-- 4) get_open_board — ownership-safe board feed (eligible open requests) ------
create or replace function public.get_open_board()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller  uuid := (select id from learner where auth_user_id = auth.uid());
  v_country text;
begin
  if v_caller is null then return '[]'::jsonb; end if;
  select country into v_country from learner where id = v_caller;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'request_id', r.id,
        'topic', r.topic,
        'role_domain', r.role_domain,
        'level', r.level,
        'interview_types', r.interview_types,
        'description', r.description,
        'requester_name', rl.full_name,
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
      and (r.expires_at is null or r.expires_at > now())
      and (r.cross_country_ok = true or rl.country is not distinct from v_country)
      and (select count(*) from session se where se.request_id = r.id and se.status = 'scheduled') < r.max_sessions
      and exists (select 1 from slot s where s.request_id = r.id and s.status = 'open' and s.start_time > now())
  ), '[]'::jsonb);
end;
$$;
grant execute on function public.get_open_board() to authenticated;

-- 5) get_my_incoming_handraises — volunteers who raised a hand on MY requests -
create or replace function public.get_my_incoming_handraises()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
begin
  if v_caller is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'invitation_id', i.id,
        'volunteer_name', vol.full_name,
        'volunteer_summary', (vol.normalized_profile -> 'output' ->> 'profile_summary'),
        'topic', r.topic,
        'role_domain', r.role_domain,
        'level', r.level,
        'interview_types', r.interview_types,
        'proposed_start', s.start_time,
        'proposed_end', s.end_time,
        'slot_status', s.status
      )
      order by i.created_at desc
    )
    from invitation i
    join request r on r.id = i.request_id
    join learner vol on vol.id = i.inviter_learner_id
    left join slot s on s.id = i.proposed_slot_id
    where i.invitee_learner_id = v_caller
      and i.origin = 'volunteer_handraise'
      and i.status = 'pending'
  ), '[]'::jsonb);
end;
$$;
grant execute on function public.get_my_incoming_handraises() to authenticated;

-- 6) get_my_pending_invitations — restrict to requester-invites (you were invited).
--    (Hand-raises on your own requests are surfaced by get_my_incoming_handraises.)
create or replace function public.get_my_pending_invitations()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
begin
  if v_caller is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'invitation_id', i.id,
        'request_id', r.id,
        'inviter_name', inv.full_name,
        'topic', r.topic,
        'role_domain', r.role_domain,
        'level', r.level,
        'interview_types', r.interview_types,
        'description', r.description,
        'slots', coalesce((
          select jsonb_agg(
            jsonb_build_object('id', s.id, 'start_time', s.start_time, 'end_time', s.end_time)
            order by s.start_time
          )
          from slot s
          where s.request_id = r.id and s.status = 'open'
        ), '[]'::jsonb)
      )
      order by i.created_at desc
    )
    from invitation i
    join request r on r.id = i.request_id
    join learner inv on inv.id = i.inviter_learner_id
    where i.invitee_learner_id = v_caller
      and i.status = 'pending'
      and i.origin = 'requester_invite'
  ), '[]'::jsonb);
end;
$$;
grant execute on function public.get_my_pending_invitations() to authenticated;
