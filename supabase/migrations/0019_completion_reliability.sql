-- =============================================================================
-- IK Peer Mocks — Session completion + reliability scoring (migration 0019)
--
-- NOTE ON NUMBERING: "next number" — 0018 already exists, so this is 0019.
--
-- Adds: one-time cleanup of <90-min open windows; session outcome fields +
-- 'no_show' status; reliability counters/score/tier; pg_cron maintenance
-- (auto-complete past sessions, then recompute reliability); a participant
-- outcome override; and the reliability computation. Mostly additive; the only
-- existing-function change is confirm_reschedule retaining its late markers.
-- =============================================================================

-- PART 0 — extend any leftover open windows shorter than 90 minutes.
update slot
  set end_time = start_time + interval '90 minutes'
  where status = 'open' and (end_time - start_time) < interval '90 minutes';

-- PART A — session outcome fields + 'no_show' status -------------------------
alter table session add column completed_at timestamptz;
alter table session add column no_show_learner_id uuid references learner (id);
alter table session add column outcome_reported_by_learner_id uuid references learner (id);
alter table session add column outcome_note text;
alter table session add column outcome_disputed boolean not null default false;

alter table session drop constraint session_status_chk;
alter table session add constraint session_status_chk
  check (status in ('scheduled', 'cancelled', 'completed', 'needs_reconfirmation', 'no_show'));

-- PART A — reliability counters/score/tier (reconcile; 0001 had it) ----------
alter table reliability add column score integer;
alter table reliability add column tier text;
alter table reliability add column completed_count integer not null default 0;
alter table reliability add column late_cancel_count integer not null default 0;
alter table reliability add column late_rescind_count integer not null default 0;
alter table reliability add column late_edit_count integer not null default 0;
alter table reliability add column late_reschedule_count integer not null default 0;
alter table reliability add column last_computed_at timestamptz;
-- no_show_count already exists from 0001.

-- PART C — recompute_reliability (reads persisted data; tunable constants) ----
create or replace function public.recompute_reliability(p_learner_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  c_base            constant integer := 100;
  w_no_show         constant integer := 35; -- heaviest
  w_late_cancel     constant integer := 20;
  w_late_reschedule constant integer := 8;
  w_late_edit       constant integer := 6;
  w_late_rescind    constant integer := 6;
  c_cushion         constant integer := 2;  -- per completed session
  c_cushion_cap     constant integer := 20;
  t_excellent       constant integer := 85;
  t_good            constant integer := 65;
  t_mixed           constant integer := 40;
  v_completed integer; v_no_show integer; v_late_cancel integer;
  v_late_rescind integer; v_late_edit integer; v_late_reschedule integer;
  v_has_history boolean; v_score integer; v_tier text;
begin
  select count(*) into v_completed from session
    where status = 'completed' and (requester_learner_id = p_learner_id or partner_learner_id = p_learner_id);
  select count(*) into v_no_show from session
    where no_show_learner_id = p_learner_id and outcome_disputed = false;
  select count(*) into v_late_cancel from session
    where cancelled_by_learner_id = p_learner_id and cancelled_late = true;
  select count(*) into v_late_rescind from invitation
    where inviter_learner_id = p_learner_id and status = 'cancelled' and rescinded_late = true;
  select coalesce(sum(edited_late_count), 0) into v_late_edit from request
    where requester_id = p_learner_id;
  select count(*) into v_late_reschedule from session
    where reschedule_proposed_by_learner_id = p_learner_id and reschedule_proposed_late = true;

  v_has_history := (v_completed > 0 or v_no_show > 0 or v_late_cancel > 0
    or v_late_rescind > 0 or v_late_edit > 0 or v_late_reschedule > 0);

  if not v_has_history then
    v_score := null; v_tier := 'New';
  else
    v_score := c_base
      - w_no_show * v_no_show
      - w_late_cancel * v_late_cancel
      - w_late_reschedule * v_late_reschedule
      - w_late_edit * v_late_edit
      - w_late_rescind * v_late_rescind
      + least(c_cushion_cap, c_cushion * v_completed);
    if v_score < 0 then v_score := 0; end if;
    if v_score > 100 then v_score := 100; end if;
    if v_score >= t_excellent then v_tier := 'Excellent';
    elsif v_score >= t_good then v_tier := 'Good';
    elsif v_score >= t_mixed then v_tier := 'Mixed';
    else v_tier := 'Low'; end if;
  end if;

  insert into reliability (
    learner_id, score, tier, completed_count, no_show_count,
    late_cancel_count, late_rescind_count, late_edit_count, late_reschedule_count, last_computed_at
  ) values (
    p_learner_id, v_score, v_tier, v_completed, v_no_show,
    v_late_cancel, v_late_rescind, v_late_edit, v_late_reschedule, now()
  )
  on conflict (learner_id) do update set
    score = excluded.score, tier = excluded.tier, completed_count = excluded.completed_count,
    no_show_count = excluded.no_show_count, late_cancel_count = excluded.late_cancel_count,
    late_rescind_count = excluded.late_rescind_count, late_edit_count = excluded.late_edit_count,
    late_reschedule_count = excluded.late_reschedule_count, last_computed_at = now();
end; $$;
grant execute on function public.recompute_reliability(uuid) to authenticated;

create or replace function public.recompute_reliability_all()
returns void
language plpgsql security definer set search_path = public
as $$
declare r record;
begin
  for r in select id from learner loop
    perform recompute_reliability(r.id);
  end loop;
end; $$;

-- PART B — auto-complete past sessions + maintenance wrapper ------------------
create or replace function public.complete_due_sessions()
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update session set status = 'completed', completed_at = now()
   where status = 'scheduled' and end_time < now();
end; $$;

create or replace function public.run_reliability_maintenance()
returns void
language plpgsql security definer set search_path = public
as $$
begin
  perform complete_due_sessions();
  perform recompute_reliability_all();
end; $$;

-- Schedule every 15 minutes (idempotent: unschedule first if present).
do $$
begin
  perform cron.unschedule('reliability-maintenance');
exception when others then null;
end $$;
select cron.schedule('reliability-maintenance', '*/15 * * * *', $$ select public.run_reliability_maintenance(); $$);

-- PART C — confirm_reschedule: RETAIN late markers as history (only change) ---
create or replace function public.confirm_reschedule(p_session_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_sess session%rowtype; v_req request%rowtype; v_slot slot%rowtype;
  v_start timestamptz; v_end timestamptz;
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
    update session set reschedule_status = null, reschedule_proposed_start = null, reschedule_proposed_slot_id = null
      where id = v_sess.id;
    return jsonb_build_object('ok', false, 'reason', 'slot_unavailable');
  end if;
  v_start := v_sess.reschedule_proposed_start;
  if v_start is null or v_start <= now() then return jsonb_build_object('ok', false, 'reason', 'slot_in_past'); end if;
  if v_start < v_slot.start_time or (v_start + interval '90 minutes') > v_slot.end_time then
    return jsonb_build_object('ok', false, 'reason', 'invalid_start');
  end if;
  v_end := v_start + interval '90 minutes';

  if exists (
    select 1 from session s where s.status = 'scheduled' and s.id <> v_sess.id
      and (s.requester_learner_id in (v_sess.requester_learner_id, v_sess.partner_learner_id) or s.partner_learner_id in (v_sess.requester_learner_id, v_sess.partner_learner_id))
      and s.start_time < v_end and s.end_time > v_start
  ) then return jsonb_build_object('ok', false, 'reason', 'time_conflict'); end if;

  if v_sess.slot_id is not null and v_sess.slot_id <> v_slot.id then
    update slot set status = 'open' where id = v_sess.slot_id;
  end if;
  update slot set status = 'booked' where id = v_slot.id;
  -- Clear the active proposal, but KEEP reschedule_proposed_late +
  -- reschedule_proposed_by_learner_id as a historical record for reliability.
  update session
     set slot_id = v_slot.id, start_time = v_start, end_time = v_end,
         reschedule_status = null, reschedule_proposed_start = null, reschedule_proposed_slot_id = null
   where id = v_sess.id;
  return jsonb_build_object('ok', true, 'session_id', v_sess.id);
end; $$;
grant execute on function public.confirm_reschedule(uuid) to authenticated;

-- PART D — participant outcome override --------------------------------------
create or replace function public.report_session_outcome(
  p_session_id uuid, p_outcome text, p_note text
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_se session%rowtype; v_other uuid;
begin
  if v_caller is null then return jsonb_build_object('ok', false, 'reason', 'no_learner'); end if;
  if p_outcome not in ('happened', 'no_show', 'other') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_outcome');
  end if;
  select * into v_se from session where id = p_session_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if v_se.requester_learner_id <> v_caller and v_se.partner_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_your_session');
  end if;
  if v_se.status in ('cancelled', 'needs_reconfirmation') then
    return jsonb_build_object('ok', false, 'reason', 'not_reportable');
  end if;
  if v_se.end_time >= now() then return jsonb_build_object('ok', false, 'reason', 'too_early'); end if;

  v_other := case when v_se.requester_learner_id = v_caller then v_se.partner_learner_id else v_se.requester_learner_id end;

  if p_outcome = 'happened' then
    update session set status = 'completed', completed_at = coalesce(completed_at, now()),
      no_show_learner_id = null, outcome_disputed = false,
      outcome_reported_by_learner_id = v_caller, outcome_note = null
     where id = v_se.id;
  elsif p_outcome = 'no_show' then
    if v_se.no_show_learner_id = v_caller then
      -- Conflicting reports (each blames the other) -> dispute, penalize neither.
      update session set status = 'completed', completed_at = coalesce(completed_at, now()),
        no_show_learner_id = null, outcome_disputed = true, outcome_reported_by_learner_id = v_caller
       where id = v_se.id;
    else
      update session set status = 'no_show', no_show_learner_id = v_other,
        outcome_disputed = false, outcome_reported_by_learner_id = v_caller
       where id = v_se.id;
    end if;
  else -- 'other'
    update session set status = 'completed', completed_at = coalesce(completed_at, now()),
      outcome_note = p_note, no_show_learner_id = null, outcome_disputed = false,
      outcome_reported_by_learner_id = v_caller
     where id = v_se.id;
  end if;

  perform recompute_reliability(v_se.requester_learner_id);
  perform recompute_reliability(v_se.partner_learner_id);
  return jsonb_build_object('ok', true);
end; $$;
grant execute on function public.report_session_outcome(uuid, text, text) to authenticated;

-- PART D — get_session_detail: add outcome fields ----------------------------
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
    'completed_at', v_se.completed_at,
    'outcome_disputed', v_se.outcome_disputed,
    'outcome_note', v_se.outcome_note,
    'no_show_is_me', (v_se.no_show_learner_id = v_caller),
    'no_show_is_other', (v_se.no_show_learner_id = v_other),
    'outcome_reported', (v_se.outcome_reported_by_learner_id is not null),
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
