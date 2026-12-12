-- 0035_expiry_cap_and_started_times.sql
--
-- Three rules that read the clock too loosely. Each function is otherwise
-- unchanged from its live definition.
--
-- 1) The cap of three open requests. A request expires at the end of its life
--    (7 days, or when its last free time ends), but nothing flips its status,
--    so an expired request kept one of the learner's three places until they
--    closed or deleted it by hand, while the app said expiry frees a place.
--    enforce_open_request_limit now counts a request only while it is open and
--    not expired. The app counts the same way (lib/request-life.ts).
--
-- 2) Withdrawing "late". rescind_invitation marked a withdrawal late when ANY
--    open free time of the request started within the next 24 hours. Free
--    times that have passed stay "open", so one old free time made every later
--    withdrawal on that request count against reliability. Now:
--      - an invitation is late when a free time that can still be booked has
--        a start within the next 24 hours;
--      - a raised hand (which its volunteer can now withdraw from Browse) is
--        late when the start that volunteer proposed is still ahead and no
--        more than 24 hours away.
--
-- 3) Changing a request's times. apply_request_slot_changes sent every
--    "scheduled" mock on the request back for reconfirmation, including one
--    that was under way or had just ended (a mock stays "scheduled" until the
--    15-minute job marks it completed). Now only mocks that have not started
--    are sent back, only they count for "edited late" and for who is told, and
--    the window of a mock that has started is left as it is.

-- 1) ---------------------------------------------------------------------------
create or replace function public.enforce_open_request_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $function$
declare
  open_count integer;
begin
  if new.status = 'open' then
    select count(*) into open_count
      from public.request
     where requester_id = new.requester_id
       and status = 'open'
       -- An expired request no longer holds one of the three places.
       and (expires_at is null or expires_at > now());

    if open_count >= 3 then
      raise exception 'open_request_limit_reached'
        using hint = 'A learner may have at most 3 open requests at a time.';
    end if;
  end if;

  return new;
end;
$function$;

-- 2) ---------------------------------------------------------------------------
create or replace function public.rescind_invitation(p_invitation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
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

  if v_inv.origin = 'volunteer_handraise' and v_inv.proposed_start is not null then
    -- A raised hand: late when the start its volunteer proposed is still ahead
    -- and no more than 24 hours away.
    v_late := v_inv.proposed_start > now()
              and v_inv.proposed_start <= now() + interval '24 hours';
  else
    -- An invitation: late when a free time that can still be booked (90
    -- minutes still fit before it ends) has a start within the next 24 hours.
    -- A free time that has passed no longer counts.
    select exists (
      select 1 from slot
      where request_id = v_inv.request_id
        and status = 'open'
        and end_time > now() + interval '90 minutes'
        and start_time <= now() + interval '24 hours'
    ) into v_late;
  end if;

  update invitation
     set status = 'cancelled', rescinded_late = v_late, responded_at = now()
   where id = v_inv.id;

  return jsonb_build_object('ok', true, 'rescinded_late', v_late);
end;
$function$;

-- 3) ---------------------------------------------------------------------------
create or replace function public.apply_request_slot_changes(p_request_id uuid, p_slots jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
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
  -- Minimum 1 window (was 3), maximum 5.
  if v_n is null or v_n < 1 or v_n > 5 then return jsonb_build_object('ok', false, 'reason', 'invalid_slot_count'); end if;
  for v_elem in select value from jsonb_array_elements(p_slots) loop
    v_start := (v_elem->>'start')::timestamptz;
    v_end := (v_elem->>'end')::timestamptz;
    if v_start is null or v_end is null or v_end <= v_start then return jsonb_build_object('ok', false, 'reason', 'invalid_slots'); end if;
    if v_end - v_start < interval '90 minutes' then return jsonb_build_object('ok', false, 'reason', 'invalid_slots'); end if;
    if v_start <= now() then return jsonb_build_object('ok', false, 'reason', 'slot_in_past'); end if;
  end loop;

  -- "Edited late" = a mock that has not started yet begins within 24 hours.
  select exists (
    select 1 from session where request_id = p_request_id and status = 'scheduled'
      and start_time > now()
      and start_time <= now() + interval '24 hours'
  ) into v_late;
  if v_late then update request set edited_late_count = edited_late_count + 1 where id = p_request_id; end if;

  -- Who to tell: ids only. "booked" = had a session (knows the owner). A mock
  -- that has already started is not affected, so its partner is not told.
  v_affected := coalesce((
    select jsonb_agg(jsonb_build_object('id', t.learner_id, 'booked', t.booked))
    from (
      select invitee_learner_id as learner_id, false as booked
        from invitation where request_id = p_request_id and status = 'pending'
      union
      select partner_learner_id, true
        from session where request_id = p_request_id and status = 'scheduled' and start_time > now()
    ) t
  ), '[]'::jsonb);

  -- Only mocks that have not started are sent back for reconfirmation.
  update session set status = 'needs_reconfirmation', reconfirm_required_at = now(), slot_id = null
   where request_id = p_request_id and status = 'scheduled' and start_time > now();
  update invitation set status = 'cancelled', needs_reconfirm = true, responded_at = now()
   where request_id = p_request_id and status = 'pending';

  -- Replace the free times. The window of a mock that has started (the only
  -- mocks still "scheduled" here) is left as it is.
  update slot s set status = 'closed'
   where s.request_id = p_request_id and s.status in ('open', 'booked')
     and not exists (select 1 from session se where se.slot_id = s.id and se.status = 'scheduled');
  for v_elem in select value from jsonb_array_elements(p_slots) loop
    insert into slot (request_id, start_time, end_time, status)
    values (p_request_id, (v_elem->>'start')::timestamptz, (v_elem->>'end')::timestamptz, 'open');
  end loop;

  if v_req.status = 'closed' then update request set status = 'open' where id = p_request_id; end if;
  return jsonb_build_object('ok', true, 'topic', v_req.topic, 'affected', v_affected, 'edited_late', v_late);
end; $function$;

-- Access (see the rule in 0032): signed-in members and the service role only.
-- (Replacing a function keeps its grants; stated again so this file stands alone.)
revoke execute on function public.rescind_invitation(uuid) from public, anon;
revoke execute on function public.apply_request_slot_changes(uuid, jsonb) from public, anon;
grant execute on function public.rescind_invitation(uuid) to authenticated, service_role;
grant execute on function public.apply_request_slot_changes(uuid, jsonb) to authenticated, service_role;
