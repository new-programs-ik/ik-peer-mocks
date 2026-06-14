-- =============================================================================
-- IK Peer Mocks — 90-min start picking + reschedule (migration 0018)
--
-- NOTE ON NUMBERING: "next number" — 0017 already exists, so this is 0018.
--
-- A request's slots are AVAILABILITY WINDOWS (>= 90 min). A session is a fixed
-- 90 minutes carved from a window by the confirmer. One window = one booking.
-- The confirm/raise/reconfirm functions now take a chosen START and validate the
-- 90-minute session fits the window. Adds propose/confirm/reject reschedule of a
-- booked session (the OTHER participant confirms; session stays at its old time
-- until then).
--
-- RECONCILE: session already has start_time/end_time; invitation already has
-- proposed_slot_id. We ADD invitation.proposed_start and session.reschedule_*.
-- Booking-function signatures change (add p_start), so old ones are dropped.
-- =============================================================================

alter table invitation add column proposed_start timestamptz;

alter table session add column reschedule_proposed_start timestamptz;
alter table session add column reschedule_proposed_slot_id uuid references slot (id);
alter table session add column reschedule_proposed_by_learner_id uuid references learner (id);
alter table session add column reschedule_proposed_late boolean not null default false;
alter table session add column reschedule_status text
  constraint session_reschedule_status_chk check (reschedule_status is null or reschedule_status in ('proposed'));

drop function if exists public.confirm_invitation(uuid, uuid);
drop function if exists public.raise_hand(uuid, uuid);
drop function if exists public.reconfirm_session(uuid, uuid);

-- 1) confirm_invitation — invitee confirms, picking a 90-min start -----------
create or replace function public.confirm_invitation(
  p_invitation_id uuid,
  p_slot_id uuid,
  p_start timestamptz
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_inv invitation%rowtype; v_req request%rowtype; v_slot slot%rowtype;
  v_count integer; v_end timestamptz; v_session_id uuid;
begin
  if v_caller is null then return jsonb_build_object('ok', false, 'reason', 'no_learner'); end if;
  select * into v_inv from invitation where id = p_invitation_id for update;
  if not found or v_inv.origin <> 'requester_invite' then
    return jsonb_build_object('ok', false, 'reason', 'invitation_not_active');
  end if;
  if v_inv.invitee_learner_id <> v_caller then return jsonb_build_object('ok', false, 'reason', 'not_invitee'); end if;
  if v_inv.status <> 'pending' then return jsonb_build_object('ok', false, 'reason', 'invitation_not_active'); end if;

  select * into v_req from request where id = v_inv.request_id for update;
  select * into v_slot from slot where id = p_slot_id and request_id = v_inv.request_id for update;
  if not found or v_slot.status <> 'open' then return jsonb_build_object('ok', false, 'reason', 'slot_unavailable'); end if;
  if p_start <= now() then return jsonb_build_object('ok', false, 'reason', 'slot_in_past'); end if;
  if p_start < v_slot.start_time or (p_start + interval '90 minutes') > v_slot.end_time then
    return jsonb_build_object('ok', false, 'reason', 'invalid_start');
  end if;
  v_end := p_start + interval '90 minutes';

  select count(*) into v_count from session where request_id = v_inv.request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then return jsonb_build_object('ok', false, 'reason', 'request_full'); end if;

  if exists (
    select 1 from session s where s.status = 'scheduled'
      and (s.requester_learner_id in (v_caller, v_req.requester_id) or s.partner_learner_id in (v_caller, v_req.requester_id))
      and s.start_time < v_end and s.end_time > p_start
  ) then return jsonb_build_object('ok', false, 'reason', 'time_conflict'); end if;

  update slot set status = 'booked' where id = v_slot.id;
  insert into session (request_id, slot_id, requester_learner_id, partner_learner_id, start_time, end_time, status)
  values (v_inv.request_id, v_slot.id, v_req.requester_id, v_caller, p_start, v_end, 'scheduled')
  returning id into v_session_id;
  update invitation set status = 'accepted', responded_at = now() where id = v_inv.id;

  select count(*) into v_count from session where request_id = v_inv.request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then
    update request set status = 'closed' where id = v_inv.request_id;
    update slot set status = 'closed' where request_id = v_inv.request_id and status = 'open';
    update invitation set status = 'cancelled' where request_id = v_inv.request_id and status = 'pending';
  end if;
  return jsonb_build_object('ok', true, 'session_id', v_session_id);
end; $$;
grant execute on function public.confirm_invitation(uuid, uuid, timestamptz) to authenticated;

-- 2) raise_hand — volunteer proposes a window + 90-min start ------------------
create or replace function public.raise_hand(
  p_request_id uuid, p_slot_id uuid, p_start timestamptz
) returns jsonb
language plpgsql security definer set search_path = public
as $$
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
end; $$;
grant execute on function public.raise_hand(uuid, uuid, timestamptz) to authenticated;

-- 3) confirm_handraise — owner confirms the volunteer's proposed start --------
create or replace function public.confirm_handraise(p_invitation_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_inv invitation%rowtype; v_req request%rowtype; v_slot slot%rowtype;
  v_count integer; v_start timestamptz; v_end timestamptz; v_session_id uuid;
begin
  if v_caller is null then return jsonb_build_object('ok', false, 'reason', 'no_learner'); end if;
  select * into v_inv from invitation where id = p_invitation_id for update;
  if not found or v_inv.origin <> 'volunteer_handraise' then return jsonb_build_object('ok', false, 'reason', 'invitation_not_active'); end if;
  if v_inv.invitee_learner_id <> v_caller then return jsonb_build_object('ok', false, 'reason', 'not_owner'); end if;
  if v_inv.status <> 'pending' then return jsonb_build_object('ok', false, 'reason', 'invitation_not_active'); end if;

  select * into v_req from request where id = v_inv.request_id for update;
  select * into v_slot from slot where id = v_inv.proposed_slot_id for update;
  if not found or v_slot.status <> 'open' then return jsonb_build_object('ok', false, 'reason', 'slot_unavailable'); end if;
  v_start := v_inv.proposed_start;
  if v_start is null or v_start <= now() then return jsonb_build_object('ok', false, 'reason', 'slot_in_past'); end if;
  if v_start < v_slot.start_time or (v_start + interval '90 minutes') > v_slot.end_time then
    return jsonb_build_object('ok', false, 'reason', 'invalid_start');
  end if;
  v_end := v_start + interval '90 minutes';

  select count(*) into v_count from session where request_id = v_inv.request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then return jsonb_build_object('ok', false, 'reason', 'request_full'); end if;

  if exists (
    select 1 from session s where s.status = 'scheduled'
      and (s.requester_learner_id in (v_req.requester_id, v_inv.inviter_learner_id) or s.partner_learner_id in (v_req.requester_id, v_inv.inviter_learner_id))
      and s.start_time < v_end and s.end_time > v_start
  ) then return jsonb_build_object('ok', false, 'reason', 'time_conflict'); end if;

  update slot set status = 'booked' where id = v_slot.id;
  insert into session (request_id, slot_id, requester_learner_id, partner_learner_id, start_time, end_time, status)
  values (v_inv.request_id, v_slot.id, v_req.requester_id, v_inv.inviter_learner_id, v_start, v_end, 'scheduled')
  returning id into v_session_id;
  update invitation set status = 'accepted', responded_at = now() where id = v_inv.id;

  select count(*) into v_count from session where request_id = v_inv.request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then
    update request set status = 'closed' where id = v_inv.request_id;
    update slot set status = 'closed' where request_id = v_inv.request_id and status = 'open';
    update invitation set status = 'cancelled' where request_id = v_inv.request_id and status = 'pending';
  end if;
  return jsonb_build_object('ok', true, 'session_id', v_session_id);
end; $$;
grant execute on function public.confirm_handraise(uuid) to authenticated;

-- 4) reconfirm_session — re-pick a window + 90-min start ---------------------
create or replace function public.reconfirm_session(
  p_session_id uuid, p_slot_id uuid, p_start timestamptz
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_sess session%rowtype; v_req request%rowtype; v_slot slot%rowtype;
  v_count integer; v_end timestamptz;
begin
  if v_caller is null then return jsonb_build_object('ok', false, 'reason', 'no_learner'); end if;
  select * into v_sess from session where id = p_session_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_reconfirmable'); end if;
  if v_sess.requester_learner_id <> v_caller and v_sess.partner_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_your_session');
  end if;
  if v_sess.status <> 'needs_reconfirmation' then return jsonb_build_object('ok', false, 'reason', 'not_reconfirmable'); end if;

  select * into v_req from request where id = v_sess.request_id for update;
  select * into v_slot from slot where id = p_slot_id and request_id = v_sess.request_id for update;
  if not found or v_slot.status <> 'open' then return jsonb_build_object('ok', false, 'reason', 'slot_unavailable'); end if;
  if p_start <= now() then return jsonb_build_object('ok', false, 'reason', 'slot_in_past'); end if;
  if p_start < v_slot.start_time or (p_start + interval '90 minutes') > v_slot.end_time then
    return jsonb_build_object('ok', false, 'reason', 'invalid_start');
  end if;
  v_end := p_start + interval '90 minutes';

  select count(*) into v_count from session where request_id = v_sess.request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then return jsonb_build_object('ok', false, 'reason', 'request_full'); end if;

  if exists (
    select 1 from session s where s.status = 'scheduled'
      and (s.requester_learner_id in (v_sess.requester_learner_id, v_sess.partner_learner_id) or s.partner_learner_id in (v_sess.requester_learner_id, v_sess.partner_learner_id))
      and s.start_time < v_end and s.end_time > p_start
  ) then return jsonb_build_object('ok', false, 'reason', 'time_conflict'); end if;

  update slot set status = 'booked' where id = v_slot.id;
  update session set slot_id = v_slot.id, start_time = p_start, end_time = v_end, status = 'scheduled', reconfirm_required_at = null
   where id = v_sess.id;

  select count(*) into v_count from session where request_id = v_sess.request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then
    update request set status = 'closed' where id = v_sess.request_id;
    update slot set status = 'closed' where request_id = v_sess.request_id and status = 'open';
    update invitation set status = 'cancelled' where request_id = v_sess.request_id and status = 'pending';
  end if;
  return jsonb_build_object('ok', true, 'session_id', v_sess.id);
end; $$;
grant execute on function public.reconfirm_session(uuid, uuid, timestamptz) to authenticated;

-- 5) propose_reschedule — a participant proposes a new 90-min start -----------
create or replace function public.propose_reschedule(
  p_session_id uuid, p_slot_id uuid, p_start timestamptz
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_sess session%rowtype; v_slot slot%rowtype; v_late boolean;
begin
  if v_caller is null then return jsonb_build_object('ok', false, 'reason', 'no_learner'); end if;
  select * into v_sess from session where id = p_session_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_reschedulable'); end if;
  if v_sess.requester_learner_id <> v_caller and v_sess.partner_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_your_session');
  end if;
  if v_sess.status <> 'scheduled' then return jsonb_build_object('ok', false, 'reason', 'not_reschedulable'); end if;
  if v_sess.reschedule_status is not null then return jsonb_build_object('ok', false, 'reason', 'already_proposed'); end if;

  select * into v_slot from slot where id = p_slot_id and request_id = v_sess.request_id for update;
  if not found or (v_slot.status <> 'open' and v_slot.id <> v_sess.slot_id) then
    return jsonb_build_object('ok', false, 'reason', 'slot_unavailable');
  end if;
  if p_start <= now() then return jsonb_build_object('ok', false, 'reason', 'slot_in_past'); end if;
  if p_start < v_slot.start_time or (p_start + interval '90 minutes') > v_slot.end_time then
    return jsonb_build_object('ok', false, 'reason', 'invalid_start');
  end if;

  v_late := v_sess.start_time <= now() + interval '24 hours';
  update session
     set reschedule_proposed_start = p_start,
         reschedule_proposed_slot_id = p_slot_id,
         reschedule_proposed_by_learner_id = v_caller,
         reschedule_proposed_late = v_late,
         reschedule_status = 'proposed'
   where id = v_sess.id;
  return jsonb_build_object('ok', true, 'reschedule_late', v_late);
end; $$;
grant execute on function public.propose_reschedule(uuid, uuid, timestamptz) to authenticated;

-- 6) confirm_reschedule — the OTHER participant confirms ----------------------
create or replace function public.confirm_reschedule(p_session_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_sess session%rowtype; v_req request%rowtype; v_slot slot%rowtype;
  v_count integer; v_start timestamptz; v_end timestamptz;
begin
  if v_caller is null then return jsonb_build_object('ok', false, 'reason', 'no_learner'); end if;
  select * into v_sess from session where id = p_session_id for update;
  if not found or v_sess.reschedule_status is null then return jsonb_build_object('ok', false, 'reason', 'no_proposal'); end if;
  if v_sess.requester_learner_id <> v_caller and v_sess.partner_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_your_session');
  end if;
  if v_sess.reschedule_proposed_by_learner_id = v_caller then
    return jsonb_build_object('ok', false, 'reason', 'must_be_other_party');
  end if;

  select * into v_req from request where id = v_sess.request_id for update;
  select * into v_slot from slot where id = v_sess.reschedule_proposed_slot_id for update;
  if not found or (v_slot.status <> 'open' and v_slot.id <> v_sess.slot_id) then
    -- proposal went stale; clear it.
    update session set reschedule_status = null, reschedule_proposed_start = null,
      reschedule_proposed_slot_id = null, reschedule_proposed_by_learner_id = null,
      reschedule_proposed_late = false where id = v_sess.id;
    return jsonb_build_object('ok', false, 'reason', 'slot_unavailable');
  end if;
  v_start := v_sess.reschedule_proposed_start;
  if v_start is null or v_start <= now() then
    return jsonb_build_object('ok', false, 'reason', 'slot_in_past');
  end if;
  if v_start < v_slot.start_time or (v_start + interval '90 minutes') > v_slot.end_time then
    return jsonb_build_object('ok', false, 'reason', 'invalid_start');
  end if;
  v_end := v_start + interval '90 minutes';

  -- No-overlap for both, excluding THIS session (it's moving).
  if exists (
    select 1 from session s where s.status = 'scheduled' and s.id <> v_sess.id
      and (s.requester_learner_id in (v_sess.requester_learner_id, v_sess.partner_learner_id) or s.partner_learner_id in (v_sess.requester_learner_id, v_sess.partner_learner_id))
      and s.start_time < v_end and s.end_time > v_start
  ) then return jsonb_build_object('ok', false, 'reason', 'time_conflict'); end if;

  -- Free the OLD window unless it's the same as the new one.
  if v_sess.slot_id is not null and v_sess.slot_id <> v_slot.id then
    update slot set status = 'open' where id = v_sess.slot_id;
  end if;
  update slot set status = 'booked' where id = v_slot.id;
  update session
     set slot_id = v_slot.id, start_time = v_start, end_time = v_end,
         reschedule_status = null, reschedule_proposed_start = null,
         reschedule_proposed_slot_id = null, reschedule_proposed_by_learner_id = null,
         reschedule_proposed_late = false
   where id = v_sess.id;
  return jsonb_build_object('ok', true, 'session_id', v_sess.id);
end; $$;
grant execute on function public.confirm_reschedule(uuid) to authenticated;

-- 7) reject_reschedule — either participant clears the proposal ---------------
create or replace function public.reject_reschedule(p_session_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_sess session%rowtype;
begin
  if v_caller is null then return jsonb_build_object('ok', false, 'reason', 'no_learner'); end if;
  select * into v_sess from session where id = p_session_id for update;
  if not found or v_sess.reschedule_status is null then return jsonb_build_object('ok', false, 'reason', 'no_proposal'); end if;
  if v_sess.requester_learner_id <> v_caller and v_sess.partner_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_your_session');
  end if;
  update session set reschedule_status = null, reschedule_proposed_start = null,
    reschedule_proposed_slot_id = null, reschedule_proposed_by_learner_id = null,
    reschedule_proposed_late = false where id = v_sess.id;
  return jsonb_build_object('ok', true);
end; $$;
grant execute on function public.reject_reschedule(uuid) to authenticated;

-- 8) apply_request_slot_changes — window minimum is now 90 minutes -----------
create or replace function public.apply_request_slot_changes(
  p_request_id uuid, p_slots jsonb
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_req request%rowtype; v_affected jsonb; v_late boolean; v_n integer; v_elem jsonb;
  v_start timestamptz; v_end timestamptz;
begin
  if v_caller is null then return jsonb_build_object('ok', false, 'reason', 'no_learner'); end if;
  select * into v_req from request where id = p_request_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'request_not_found'); end if;
  if v_req.requester_id <> v_caller then return jsonb_build_object('ok', false, 'reason', 'not_owner'); end if;
  if v_req.status <> 'open' then return jsonb_build_object('ok', false, 'reason', 'request_not_open'); end if;

  v_n := jsonb_array_length(p_slots);
  if v_n is null or v_n < 3 or v_n > 5 then return jsonb_build_object('ok', false, 'reason', 'invalid_slot_count'); end if;
  for v_elem in select value from jsonb_array_elements(p_slots) loop
    v_start := (v_elem->>'start')::timestamptz;
    v_end := (v_elem->>'end')::timestamptz;
    if v_start is null or v_end is null or v_end <= v_start then return jsonb_build_object('ok', false, 'reason', 'invalid_slots'); end if;
    if v_end - v_start < interval '90 minutes' then return jsonb_build_object('ok', false, 'reason', 'invalid_slots'); end if;
    if v_start <= now() then return jsonb_build_object('ok', false, 'reason', 'slot_in_past'); end if;
  end loop;

  select exists (
    select 1 from session where request_id = p_request_id and status = 'scheduled'
      and start_time <= now() + interval '24 hours'
  ) into v_late;
  if v_late then update request set edited_late_count = edited_late_count + 1 where id = p_request_id; end if;

  v_affected := coalesce((
    select jsonb_agg(distinct jsonb_build_object('email', l.email, 'name', l.full_name))
    from learner l
    where l.id in (
      select invitee_learner_id from invitation where request_id = p_request_id and status = 'pending'
      union
      select partner_learner_id from session where request_id = p_request_id and status = 'scheduled'
    )
  ), '[]'::jsonb);

  update session set status = 'needs_reconfirmation', reconfirm_required_at = now(), slot_id = null
   where request_id = p_request_id and status = 'scheduled';
  update invitation set status = 'cancelled', needs_reconfirm = true, responded_at = now()
   where request_id = p_request_id and status = 'pending';

  update slot set status = 'closed' where request_id = p_request_id and status in ('open', 'booked');
  for v_elem in select value from jsonb_array_elements(p_slots) loop
    insert into slot (request_id, start_time, end_time, status)
    values (p_request_id, (v_elem->>'start')::timestamptz, (v_elem->>'end')::timestamptz, 'open');
  end loop;

  if v_req.status = 'closed' then update request set status = 'open' where id = p_request_id; end if;
  return jsonb_build_object('ok', true, 'topic', v_req.topic, 'affected', v_affected, 'edited_late', v_late);
end; $$;
grant execute on function public.apply_request_slot_changes(uuid, jsonb) to authenticated;

-- 9) get_session_detail — add reschedule info + current window slot ----------
create or replace function public.get_session_detail(p_session_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_se session%rowtype; v_req request%rowtype; v_other uuid;
begin
  if v_caller is null then return null; end if;
  select * into v_se from session where id = p_session_id;
  if not found then return null; end if;
  if v_se.requester_learner_id <> v_caller and v_se.partner_learner_id <> v_caller then return null; end if;
  select * into v_req from request where id = v_se.request_id;
  v_other := case when v_se.requester_learner_id = v_caller then v_se.partner_learner_id else v_se.requester_learner_id end;

  return jsonb_build_object(
    'session_id', v_se.id,
    'status', v_se.status,
    'start_time', v_se.start_time,
    'end_time', v_se.end_time,
    'meet_link', v_se.meet_link,
    'has_event', (v_se.calendar_event_id is not null),
    'cancelled_by_me', (v_se.cancelled_by_learner_id = v_caller),
    'cancel_reason', v_se.cancel_reason,
    'reschedule_status', v_se.reschedule_status,
    'reschedule_proposed_start', v_se.reschedule_proposed_start,
    'reschedule_proposed_by_me', (v_se.reschedule_proposed_by_learner_id = v_caller),
    'request_id', v_se.request_id,
    'topic', v_req.topic,
    'role_domain', v_req.role_domain,
    'level', v_req.level,
    'interview_types', v_req.interview_types,
    'description', v_req.description,
    'other_name', (select full_name from learner where id = v_other),
    'other_summary', (select normalized_profile -> 'output' ->> 'profile_summary' from learner where id = v_other),
    'other_timezone', (select timezone from learner where id = v_other),
    'viewer_timezone', (select timezone from learner where id = v_caller),
    'current_slot', (select jsonb_build_object('id', s.id, 'start_time', s.start_time, 'end_time', s.end_time) from slot s where s.id = v_se.slot_id),
    'slots', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'start_time', s.start_time, 'end_time', s.end_time) order by s.start_time)
      from slot s where s.request_id = v_se.request_id and s.status = 'open'
    ), '[]'::jsonb)
  );
end; $$;
grant execute on function public.get_session_detail(uuid) to authenticated;
