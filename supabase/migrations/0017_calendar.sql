-- =============================================================================
-- IK Peer Mocks — Calendar fields + session detail read (migration 0017)
--
-- NOTE ON NUMBERING: "next number" — 0016 already exists, so this is 0017.
--
-- RECONCILE: 0001's session already has meet_link and gcal_event_id. Rename
-- gcal_event_id -> calendar_event_id (don't duplicate); meet_link is reused.
-- Calendar events are written server-side (service-role), so no RLS change.
--
-- Also adds get_session_detail (participants-only enriched read for the session
-- detail page) and extends get_my_sessions with meet_link.
-- =============================================================================

alter table session rename column gcal_event_id to calendar_event_id;
-- meet_link already exists from 0001.

-- Participants-only enriched read for /sessions/[id]. Returns null if the caller
-- isn't a participant (page treats that as not-found).
create or replace function public.get_session_detail(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_se     session%rowtype;
  v_req    request%rowtype;
  v_other  uuid;
begin
  if v_caller is null then return null; end if;
  select * into v_se from session where id = p_session_id;
  if not found then return null; end if;
  if v_se.requester_learner_id <> v_caller and v_se.partner_learner_id <> v_caller then
    return null;
  end if;
  select * into v_req from request where id = v_se.request_id;
  v_other := case when v_se.requester_learner_id = v_caller
                  then v_se.partner_learner_id else v_se.requester_learner_id end;

  return jsonb_build_object(
    'session_id', v_se.id,
    'status', v_se.status,
    'start_time', v_se.start_time,
    'end_time', v_se.end_time,
    'meet_link', v_se.meet_link,
    'has_event', (v_se.calendar_event_id is not null),
    'cancelled_by_me', (v_se.cancelled_by_learner_id = v_caller),
    'cancel_reason', v_se.cancel_reason,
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
    'slots', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', s.id, 'start_time', s.start_time, 'end_time', s.end_time)
        order by s.start_time
      )
      from slot s where s.request_id = v_se.request_id and s.status = 'open'
    ), '[]'::jsonb)
  );
end;
$$;
grant execute on function public.get_session_detail(uuid) to authenticated;

-- Extend get_my_sessions with meet_link (+ session_id already returned).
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
        'meet_link', se.meet_link,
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
