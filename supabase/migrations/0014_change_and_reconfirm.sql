-- =============================================================================
-- IK Peer Mocks — Change-and-reconfirm for requests (migration 0014)
--
-- NOTE ON NUMBERING: requested as "e.g. 0013", but 0013 already exists
-- (0013_cancel_session.sql). Numbered 0014 to keep ordering unambiguous.
--
-- Replaces the interim "block editing when there are bookings" guardrail with a
-- proper change-and-reconfirm model:
--   * TIME/SLOT change  -> REVOKE: pending invites -> cancelled (needs_reconfirm),
--     scheduled sessions -> 'needs_reconfirmation' (slot freed); everyone re-picks
--     a new slot or declines (final).
--   * DETAIL-ONLY change -> NOTIFY only: nothing revoked; people are emailed.
--   * LATE edit (within 24h of a scheduled session) -> record edited_late_count.
-- Editing allowed only while request.status='open'. All mutations go through the
-- SECURITY DEFINER functions below (they bypass RLS); the 0010 slot-edit policies
-- are left in place but are no longer the edit path.
-- =============================================================================

alter table invitation add column needs_reconfirm boolean not null default false;
alter table session add column reconfirm_required_at timestamptz;
alter table request add column edited_late_count integer not null default 0;

-- ---------------------------------------------------------------------------
-- Helper: affected people (pending invitees + scheduled partners) for a request,
-- as a jsonb array of { email, name }. (Inlined per function; kept here as doc.)
-- ---------------------------------------------------------------------------

-- 1) update_request_details — DETAIL-ONLY (no slot changes) -> notify only -----
create or replace function public.update_request_details(
  p_request_id uuid,
  p_topic text,
  p_role_domain text,
  p_target_company text,
  p_level text,
  p_interview_types jsonb,
  p_description text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_req    request%rowtype;
  v_affected jsonb;
begin
  if v_caller is null then
    return jsonb_build_object('ok', false, 'reason', 'no_learner');
  end if;
  select * into v_req from request where id = p_request_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'request_not_found');
  end if;
  if v_req.requester_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_owner');
  end if;
  if v_req.status <> 'open' then
    return jsonb_build_object('ok', false, 'reason', 'request_not_open');
  end if;

  update request
     set topic = p_topic,
         role_domain = p_role_domain,
         target_company = p_target_company,
         level = p_level,
         interview_types = p_interview_types,
         description = p_description
   where id = p_request_id;

  v_affected := coalesce((
    select jsonb_agg(distinct jsonb_build_object('email', l.email, 'name', l.full_name))
    from learner l
    where l.id in (
      select invitee_learner_id from invitation where request_id = p_request_id and status = 'pending'
      union
      select partner_learner_id from session where request_id = p_request_id and status = 'scheduled'
    )
  ), '[]'::jsonb);

  return jsonb_build_object('ok', true, 'topic', p_topic, 'affected', v_affected);
end;
$$;
grant execute on function public.update_request_details(uuid, text, text, text, text, jsonb, text) to authenticated;

-- 2) apply_request_slot_changes — TIME/SLOT change -> revoke + reconfirm -------
create or replace function public.apply_request_slot_changes(
  p_request_id uuid,
  p_slots jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_req    request%rowtype;
  v_affected jsonb;
  v_late   boolean;
  v_n      integer;
  v_elem   jsonb;
  v_start  timestamptz;
  v_end    timestamptz;
begin
  if v_caller is null then
    return jsonb_build_object('ok', false, 'reason', 'no_learner');
  end if;
  select * into v_req from request where id = p_request_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'request_not_found');
  end if;
  if v_req.requester_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_owner');
  end if;
  if v_req.status <> 'open' then
    return jsonb_build_object('ok', false, 'reason', 'request_not_open');
  end if;

  -- Validate the desired slot set (3-5; each >=60 min, end>start, future).
  v_n := jsonb_array_length(p_slots);
  if v_n is null or v_n < 3 or v_n > 5 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_slot_count');
  end if;
  for v_elem in select value from jsonb_array_elements(p_slots) loop
    v_start := (v_elem->>'start')::timestamptz;
    v_end := (v_elem->>'end')::timestamptz;
    if v_start is null or v_end is null or v_end <= v_start then
      return jsonb_build_object('ok', false, 'reason', 'invalid_slots');
    end if;
    if v_end - v_start < interval '60 minutes' then
      return jsonb_build_object('ok', false, 'reason', 'invalid_slots');
    end if;
    if v_start <= now() then
      return jsonb_build_object('ok', false, 'reason', 'slot_in_past');
    end if;
  end loop;

  -- Late edit? (within 24h of any scheduled session for this request)
  select exists (
    select 1 from session
    where request_id = p_request_id and status = 'scheduled'
      and start_time <= now() + interval '24 hours'
  ) into v_late;
  if v_late then
    update request set edited_late_count = edited_late_count + 1 where id = p_request_id;
  end if;

  -- Gather affected people BEFORE revoking.
  v_affected := coalesce((
    select jsonb_agg(distinct jsonb_build_object('email', l.email, 'name', l.full_name))
    from learner l
    where l.id in (
      select invitee_learner_id from invitation where request_id = p_request_id and status = 'pending'
      union
      select partner_learner_id from session where request_id = p_request_id and status = 'scheduled'
    )
  ), '[]'::jsonb);

  -- REVOKE: scheduled sessions -> needs_reconfirmation (slot freed); pending
  -- invitations -> cancelled (needs_reconfirm).
  update session
     set status = 'needs_reconfirmation', reconfirm_required_at = now(), slot_id = null
   where request_id = p_request_id and status = 'scheduled';
  update invitation
     set status = 'cancelled', needs_reconfirm = true, responded_at = now()
   where request_id = p_request_id and status = 'pending';

  -- Replace the slot set: close existing active slots (FK-safe; no deletes),
  -- then insert the desired slots as 'open'.
  update slot set status = 'closed'
   where request_id = p_request_id and status in ('open', 'booked');
  for v_elem in select value from jsonb_array_elements(p_slots) loop
    insert into slot (request_id, start_time, end_time, status)
    values (
      p_request_id,
      (v_elem->>'start')::timestamptz,
      (v_elem->>'end')::timestamptz,
      'open'
    );
  end loop;

  -- Capacity was freed by revoking — reopen if it had been closed.
  if v_req.status = 'closed' then
    update request set status = 'open' where id = p_request_id;
  end if;

  return jsonb_build_object('ok', true, 'topic', v_req.topic, 'affected', v_affected, 'edited_late', v_late);
end;
$$;
grant execute on function public.apply_request_slot_changes(uuid, jsonb) to authenticated;

-- 3) reconfirm_session — affected person re-picks a slot (atomic) -------------
create or replace function public.reconfirm_session(
  p_session_id uuid,
  p_slot_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_sess   session%rowtype;
  v_req    request%rowtype;
  v_slot   slot%rowtype;
  v_count  integer;
begin
  if v_caller is null then
    return jsonb_build_object('ok', false, 'reason', 'no_learner');
  end if;

  select * into v_sess from session where id = p_session_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_reconfirmable');
  end if;
  if v_sess.requester_learner_id <> v_caller and v_sess.partner_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_your_session');
  end if;
  if v_sess.status <> 'needs_reconfirmation' then
    return jsonb_build_object('ok', false, 'reason', 'not_reconfirmable');
  end if;

  select * into v_req from request where id = v_sess.request_id for update;

  select * into v_slot from slot
    where id = p_slot_id and request_id = v_sess.request_id
    for update;
  if not found or v_slot.status <> 'open' then
    return jsonb_build_object('ok', false, 'reason', 'slot_unavailable');
  end if;
  if v_slot.start_time <= now() then
    return jsonb_build_object('ok', false, 'reason', 'slot_in_past');
  end if;

  select count(*) into v_count
    from session where request_id = v_sess.request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then
    return jsonb_build_object('ok', false, 'reason', 'request_full');
  end if;

  if exists (
    select 1 from session s
    where s.status = 'scheduled'
      and (
        s.requester_learner_id in (v_sess.requester_learner_id, v_sess.partner_learner_id)
        or s.partner_learner_id in (v_sess.requester_learner_id, v_sess.partner_learner_id)
      )
      and s.start_time < v_slot.end_time
      and s.end_time > v_slot.start_time
  ) then
    return jsonb_build_object('ok', false, 'reason', 'time_conflict');
  end if;

  update slot set status = 'booked' where id = v_slot.id;
  update session
     set slot_id = v_slot.id, start_time = v_slot.start_time, end_time = v_slot.end_time,
         status = 'scheduled', reconfirm_required_at = null
   where id = v_sess.id;

  select count(*) into v_count
    from session where request_id = v_sess.request_id and status = 'scheduled';
  if v_count >= v_req.max_sessions then
    update request set status = 'closed' where id = v_sess.request_id;
    update slot set status = 'closed'
      where request_id = v_sess.request_id and status = 'open';
    update invitation set status = 'cancelled'
      where request_id = v_sess.request_id and status = 'pending';
  end if;

  return jsonb_build_object('ok', true, 'session_id', v_sess.id);
end;
$$;
grant execute on function public.reconfirm_session(uuid, uuid) to authenticated;

-- 4) decline_reconfirmation — affected person declines (final) ---------------
create or replace function public.decline_reconfirmation(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_sess   session%rowtype;
begin
  if v_caller is null then
    return jsonb_build_object('ok', false, 'reason', 'no_learner');
  end if;
  select * into v_sess from session where id = p_session_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_reconfirmable');
  end if;
  if v_sess.requester_learner_id <> v_caller and v_sess.partner_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_your_session');
  end if;
  if v_sess.status <> 'needs_reconfirmation' then
    return jsonb_build_object('ok', false, 'reason', 'not_reconfirmable');
  end if;

  update session
     set status = 'cancelled',
         cancelled_by_learner_id = v_caller,
         cancel_reason = 'Declined after the request times changed',
         cancelled_at = now(),
         slot_id = null
   where id = v_sess.id;

  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.decline_reconfirmation(uuid) to authenticated;

-- 5) get_my_reconfirm_sessions — read (surfaces other name + new open slots) --
create or replace function public.get_my_reconfirm_sessions()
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
        'request_id', se.request_id,
        'topic', r.topic,
        'other_name', other.full_name,
        'original_start', se.start_time,
        'original_end', se.end_time,
        'slots', coalesce((
          select jsonb_agg(
            jsonb_build_object('id', s.id, 'start_time', s.start_time, 'end_time', s.end_time)
            order by s.start_time
          )
          from slot s
          where s.request_id = se.request_id and s.status = 'open'
        ), '[]'::jsonb)
      )
      order by se.reconfirm_required_at desc
    )
    from session se
    join request r on r.id = se.request_id
    join learner other on other.id = (
      case when se.requester_learner_id = v_caller then se.partner_learner_id
           else se.requester_learner_id end
    )
    where (se.requester_learner_id = v_caller or se.partner_learner_id = v_caller)
      and se.status = 'needs_reconfirmation'
  ), '[]'::jsonb);
end;
$$;
grant execute on function public.get_my_reconfirm_sessions() to authenticated;
