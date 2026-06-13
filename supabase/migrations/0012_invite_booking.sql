-- =============================================================================
-- IK Peer Mocks — Invite + confirm + booking flow (migration 0012)
--
-- NOTE ON NUMBERING: requested as "e.g. 0011", but 0011 already exists
-- (0011_open_request_cap.sql). Numbered 0012 to keep ordering unambiguous.
--
-- Reconciles invitation/session from 0001 to the target shapes (renames existing
-- columns rather than duplicating), adds invitee-visibility RLS, and adds
-- SECURITY DEFINER functions that perform all mutations atomically (via
-- auth.uid()). Plus two SECURITY DEFINER read functions so an invitee/participant
-- can see the OTHER person's name (RLS exposes only a learner's own row, and the
-- brief forbids the service-role key in the app). Existing learner/request/slot
-- policies and the 0009/0010/0011 functions/triggers are unchanged.
-- =============================================================================

-- ---- invitation: reconcile to target shape --------------------------------
-- 0001 had: invitee_id (not null), status text, round_number, expires_at.
alter table invitation rename column invitee_id to invitee_learner_id;
alter table invitation add column inviter_learner_id uuid references learner (id);
alter table invitation add column rescinded_late boolean not null default false;
alter table invitation add column created_at timestamptz not null default now();
alter table invitation add column responded_at timestamptz;
alter table invitation alter column status set default 'pending';
update invitation set status = 'pending' where status is null;
alter table invitation
  add constraint invitation_status_chk
  check (status in ('pending', 'accepted', 'declined', 'cancelled'));
alter index idx_invitation_invitee_id rename to idx_invitation_invitee_learner_id;
create index idx_invitation_request_invitee on invitation (request_id, invitee_learner_id);
-- (round_number / expires_at are kept, nullable, for the later alternative-rounds flow.)

-- ---- session: reconcile to target shape -----------------------------------
-- 0001 had: participant_a_id/participant_b_id (not null), scheduled_at, status, ...
alter table session rename column participant_a_id to requester_learner_id;
alter table session rename column participant_b_id to partner_learner_id;
alter table session add column slot_id uuid references slot (id);
alter table session add column start_time timestamptz;
alter table session add column end_time timestamptz;
alter table session add column created_at timestamptz not null default now();
alter table session alter column status set default 'scheduled';
update session set status = 'scheduled' where status is null;
-- 'needs_reconfirmation' is included now as forward-prep for Step 4c (nothing
-- sets it yet).
alter table session
  add constraint session_status_chk
  check (status in ('scheduled', 'cancelled', 'completed', 'needs_reconfirmation'));
alter index idx_session_participant_a_id rename to idx_session_requester_learner_id;
alter index idx_session_participant_b_id rename to idx_session_partner_learner_id;
create index idx_session_slot_id on session (slot_id);
-- (scheduled_at / meet_link / gcal_event_id / did_it_happen_* / cancelled_* kept.)

-- ===========================================================================
-- RLS policies (tables already have RLS enabled; these ADD to existing ones)
-- ===========================================================================

create policy "invitation_select_party" on invitation
  for select
  using (
    inviter_learner_id = (select id from public.learner where auth_user_id = (select auth.uid()))
    or invitee_learner_id = (select id from public.learner where auth_user_id = (select auth.uid()))
  );

create policy "request_select_invitee" on request
  for select
  using (
    exists (
      select 1 from public.invitation i
      where i.request_id = request.id
        and i.status = 'pending'
        and i.invitee_learner_id = (select id from public.learner where auth_user_id = (select auth.uid()))
    )
  );

create policy "slot_select_invitee" on slot
  for select
  using (
    slot.status = 'open'
    and exists (
      select 1 from public.invitation i
      where i.request_id = slot.request_id
        and i.status = 'pending'
        and i.invitee_learner_id = (select id from public.learner where auth_user_id = (select auth.uid()))
    )
  );

create policy "session_select_party" on session
  for select
  using (
    requester_learner_id = (select id from public.learner where auth_user_id = (select auth.uid()))
    or partner_learner_id = (select id from public.learner where auth_user_id = (select auth.uid()))
  );

-- ===========================================================================
-- Mutation functions (SECURITY DEFINER; caller resolved via auth.uid()).
-- All return jsonb { ok, reason?, ... }.
-- ===========================================================================

-- 1) create_invitation -------------------------------------------------------
create or replace function public.create_invitation(
  p_request_id uuid,
  p_invitee_learner_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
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
$$;
grant execute on function public.create_invitation(uuid, uuid) to authenticated;

-- 2) confirm_invitation (THE ATOMIC ONE) ------------------------------------
create or replace function public.confirm_invitation(
  p_invitation_id uuid,
  p_slot_id uuid
) returns jsonb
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
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'invitation_not_active');
  end if;
  if v_inv.invitee_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_invitee');
  end if;
  if v_inv.status <> 'pending' then
    return jsonb_build_object('ok', false, 'reason', 'invitation_not_active');
  end if;

  select * into v_req from request where id = v_inv.request_id for update;

  select * into v_slot from slot
    where id = p_slot_id and request_id = v_inv.request_id
    for update;
  if not found or v_slot.status <> 'open' then
    return jsonb_build_object('ok', false, 'reason', 'slot_unavailable');
  end if;

  -- Reject past slots.
  if v_slot.start_time <= now() then
    return jsonb_build_object('ok', false, 'reason', 'slot_in_past');
  end if;

  select count(*) into v_count
    from session where request_id = v_inv.request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then
    return jsonb_build_object('ok', false, 'reason', 'request_full');
  end if;

  -- Neither invitee nor requester may already have a scheduled session
  -- overlapping the slot's [start, end).
  if exists (
    select 1 from session s
    where s.status = 'scheduled'
      and (
        s.requester_learner_id in (v_caller, v_req.requester_id)
        or s.partner_learner_id in (v_caller, v_req.requester_id)
      )
      and s.start_time < v_slot.end_time
      and s.end_time > v_slot.start_time
  ) then
    return jsonb_build_object('ok', false, 'reason', 'time_conflict');
  end if;

  -- Book it (one transaction).
  update slot set status = 'booked' where id = v_slot.id;

  insert into session (
    request_id, slot_id, requester_learner_id, partner_learner_id,
    start_time, end_time, status
  )
  values (
    v_inv.request_id, v_slot.id, v_req.requester_id, v_caller,
    v_slot.start_time, v_slot.end_time, 'scheduled'
  )
  returning id into v_session_id;

  update invitation set status = 'accepted', responded_at = now() where id = v_inv.id;

  -- If capacity is now reached, close the request + remaining open slots +
  -- cancel its other pending invitations.
  select count(*) into v_count
    from session where request_id = v_inv.request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then
    update request set status = 'closed' where id = v_inv.request_id;
    update slot set status = 'closed'
      where request_id = v_inv.request_id and status = 'open';
    update invitation set status = 'cancelled'
      where request_id = v_inv.request_id and status = 'pending';
  end if;

  return jsonb_build_object('ok', true, 'session_id', v_session_id);
end;
$$;
grant execute on function public.confirm_invitation(uuid, uuid) to authenticated;

-- 3) decline_invitation ------------------------------------------------------
create or replace function public.decline_invitation(p_invitation_id uuid)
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
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'invitation_not_active');
  end if;
  if v_inv.invitee_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_invitee');
  end if;
  if v_inv.status <> 'pending' then
    return jsonb_build_object('ok', false, 'reason', 'invitation_not_active');
  end if;

  update invitation set status = 'declined', responded_at = now() where id = v_inv.id;
  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.decline_invitation(uuid) to authenticated;

-- 4) rescind_invitation (requester withdraws a pending invite) ---------------
create or replace function public.rescind_invitation(p_invitation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_inv    invitation%rowtype;
  v_late   boolean;
begin
  if v_caller is null then
    return jsonb_build_object('ok', false, 'reason', 'no_learner');
  end if;
  select * into v_inv from invitation where id = p_invitation_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'invitation_not_active');
  end if;
  if v_inv.inviter_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_inviter');
  end if;
  if v_inv.status <> 'pending' then
    return jsonb_build_object('ok', false, 'reason', 'invitation_not_active');
  end if;

  -- "Late" = any still-open proposed slot starts within the next 24 hours.
  select exists (
    select 1 from slot
    where request_id = v_inv.request_id
      and status = 'open'
      and start_time <= now() + interval '24 hours'
  ) into v_late;

  update invitation
     set status = 'cancelled', rescinded_late = v_late, responded_at = now()
   where id = v_inv.id;

  -- NOTE: reliability scoring is deferred (Step 6). We only RECORD rescinded_late.
  return jsonb_build_object('ok', true, 'rescinded_late', v_late);
end;
$$;
grant execute on function public.rescind_invitation(uuid) to authenticated;

-- ===========================================================================
-- Read functions (SECURITY DEFINER) — surface the OTHER person's name, which
-- RLS can't (learner select is own-row only). Each is scoped to the caller.
-- ===========================================================================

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
    where i.invitee_learner_id = v_caller and i.status = 'pending'
  ), '[]'::jsonb);
end;
$$;
grant execute on function public.get_my_pending_invitations() to authenticated;

create or replace function public.get_my_sessions()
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
        'session_id', se.id,
        'topic', r.topic,
        'start_time', se.start_time,
        'end_time', se.end_time,
        'status', se.status,
        'other_name', other.full_name
      )
      order by se.start_time
    )
    from session se
    join request r on r.id = se.request_id
    join learner other on other.id = (
      case when se.requester_learner_id = v_caller then se.partner_learner_id
           else se.requester_learner_id end
    )
    where (se.requester_learner_id = v_caller or se.partner_learner_id = v_caller)
      and se.status = 'scheduled'
  ), '[]'::jsonb);
end;
$$;
grant execute on function public.get_my_sessions() to authenticated;
