-- =============================================================================
-- IK Peer Mocks — Cancel a confirmed session (migration 0013)
--
-- NOTE ON NUMBERING: requested as "e.g. 0012", but 0012 already exists
-- (0012_invite_booking.sql). Numbered 0013 to keep ordering unambiguous.
--
-- Either participant of a scheduled session can cancel it (with a reason). The
-- cancel is atomic: marks the session cancelled, frees the booked slot back to
-- 'open', reopens the request if it's closed and still within its expiry, and
-- records cancelled_late (within 24h of start) for reliability scoring LATER.
--
-- RECONCILE: 0001's session already has cancelled_at + cancelled_by, so rename
-- cancelled_by -> cancelled_by_learner_id (don't duplicate) and add the rest.
-- session.status CHECK already includes 'cancelled' (from 0012).
-- =============================================================================

alter table session rename column cancelled_by to cancelled_by_learner_id;
alter index idx_session_cancelled_by rename to idx_session_cancelled_by_learner_id;
alter table session add column cancel_reason text;
alter table session add column cancelled_late boolean not null default false;
-- (cancelled_at already exists from 0001.)

-- ---- cancel_session (atomic) ----------------------------------------------
create or replace function public.cancel_session(p_session_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_sess   session%rowtype;
  v_req    request%rowtype;
  v_slot_status text;
  v_late   boolean;
begin
  if v_caller is null then
    return jsonb_build_object('ok', false, 'reason', 'no_learner');
  end if;
  if p_reason is null or length(trim(p_reason)) < 1 then
    return jsonb_build_object('ok', false, 'reason', 'reason_required');
  end if;

  -- Lock the session (serializes concurrent cancels).
  select * into v_sess from session where id = p_session_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_cancellable');
  end if;
  if v_sess.requester_learner_id <> v_caller and v_sess.partner_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_your_session');
  end if;
  if v_sess.status <> 'scheduled' then
    return jsonb_build_object('ok', false, 'reason', 'not_cancellable');
  end if;

  -- Late if the session starts within 24h (covers already-started/past too).
  v_late := v_sess.start_time <= now() + interval '24 hours';

  update session
     set status = 'cancelled',
         cancelled_by_learner_id = v_caller,
         cancel_reason = trim(p_reason),
         cancelled_at = now(),
         cancelled_late = v_late
   where id = v_sess.id;

  -- Free the booked slot.
  if v_sess.slot_id is not null then
    select status into v_slot_status from slot where id = v_sess.slot_id for update;
    if v_slot_status = 'booked' then
      update slot set status = 'open' where id = v_sess.slot_id;
    end if;
  end if;

  -- Reopen the request if it was closed and is still within its window.
  select * into v_req from request where id = v_sess.request_id for update;
  if found and v_req.status = 'closed'
     and v_req.expires_at is not null and v_req.expires_at > now() then
    update request set status = 'open' where id = v_req.id;
  end if;

  return jsonb_build_object('ok', true, 'cancelled_late', v_late);
end;
$$;
grant execute on function public.cancel_session(uuid, text) to authenticated;

-- ---- get_my_cancelled_sessions (read; surfaces other party's name) --------
create or replace function public.get_my_cancelled_sessions()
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
    select jsonb_agg(sub.obj order by sub.ord desc)
    from (
      select
        jsonb_build_object(
          'session_id', se.id,
          'topic', r.topic,
          'start_time', se.start_time,
          'end_time', se.end_time,
          'other_name', other.full_name,
          'cancel_reason', se.cancel_reason,
          'cancelled_by_me', (se.cancelled_by_learner_id = v_caller)
        ) as obj,
        se.cancelled_at as ord
      from session se
      join request r on r.id = se.request_id
      join learner other on other.id = (
        case when se.requester_learner_id = v_caller then se.partner_learner_id
             else se.requester_learner_id end
      )
      where (se.requester_learner_id = v_caller or se.partner_learner_id = v_caller)
        and se.status = 'cancelled'
      order by se.cancelled_at desc
      limit 50
    ) sub
  ), '[]'::jsonb);
end;
$$;
grant execute on function public.get_my_cancelled_sessions() to authenticated;
