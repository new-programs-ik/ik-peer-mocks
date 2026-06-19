-- 0026_min_one_window.sql
-- Availability windows now require a MINIMUM of 1 (was 3), still up to 5.
-- This updates the server-side count check in apply_request_slot_changes (the
-- edit path). The create path inserts slots client-side under RLS and is gated
-- by the form (MIN_WINDOWS=1). Per-window rules are unchanged: each window must
-- be >= 90 minutes, end after start, and be in the future. Everything else in
-- the function is identical to 0018 — only the count bound changed (3 -> 1).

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
  -- Minimum 1 window (was 3), maximum 5.
  if v_n is null or v_n < 1 or v_n > 5 then return jsonb_build_object('ok', false, 'reason', 'invalid_slot_count'); end if;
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
