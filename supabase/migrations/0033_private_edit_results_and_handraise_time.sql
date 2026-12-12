-- 0033_private_edit_results_and_handraise_time.sql
--
-- 1) Editing a request used to hand the caller the EMAIL and NAME of everyone
--    with a pending invitation or a booked session on it (so the website could
--    email them). Any signed-in member could call the function directly and
--    read those. Both edit functions now return learner ids only
--    ({id, booked}); the website looks the emails up on the server.
--
-- 2) The owner's "raised hands" list showed the START OF THE AVAILABILITY
--    WINDOW as the proposed time, while confirming books the start the
--    volunteer actually chose (invitation.proposed_start). The list now shows
--    the chosen start.
--
-- Function bodies are otherwise unchanged from the live definitions.

create or replace function public.update_request_details(
  p_request_id uuid,
  p_topic text,
  p_role_domain text,
  p_target_company text,
  p_level text,
  p_interview_types jsonb,
  p_description text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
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

  -- Who to tell: ids only. "booked" = already has a session (knows the owner).
  v_affected := coalesce((
    select jsonb_agg(jsonb_build_object('id', t.learner_id, 'booked', t.booked))
    from (
      select invitee_learner_id as learner_id, false as booked
        from invitation where request_id = p_request_id and status = 'pending'
      union
      select partner_learner_id, true
        from session where request_id = p_request_id and status = 'scheduled'
    ) t
  ), '[]'::jsonb);

  return jsonb_build_object('ok', true, 'topic', p_topic, 'affected', v_affected);
end;
$function$;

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

  select exists (
    select 1 from session where request_id = p_request_id and status = 'scheduled'
      and start_time <= now() + interval '24 hours'
  ) into v_late;
  if v_late then update request set edited_late_count = edited_late_count + 1 where id = p_request_id; end if;

  -- Who to tell: ids only. "booked" = had a session (knows the owner).
  v_affected := coalesce((
    select jsonb_agg(jsonb_build_object('id', t.learner_id, 'booked', t.booked))
    from (
      select invitee_learner_id as learner_id, false as booked
        from invitation where request_id = p_request_id and status = 'pending'
      union
      select partner_learner_id, true
        from session where request_id = p_request_id and status = 'scheduled'
    ) t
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
end; $function$;

create or replace function public.get_my_incoming_handraises()
returns jsonb
language plpgsql
security definer
set search_path = public
as $function$
declare v_caller uuid := (select id from learner where auth_user_id = auth.uid());
begin
  if v_caller is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'invitation_id', i.id,
        'volunteer_name', case when vol.participation_mode = 'anonymous' then 'IK Learner' else vol.full_name end,
        'volunteer_summary', (vol.normalized_profile -> 'output' ->> 'profile_summary'),
        'topic', r.topic,
        'role_domain', r.role_domain,
        'level', r.level,
        'interview_types', r.interview_types,
        -- The 90-minute start the volunteer chose (not the window's start).
        'proposed_start', coalesce(i.proposed_start, s.start_time),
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
end; $function$;

-- Access (see the rule in 0032): signed-in members and the service role only.
revoke execute on function public.update_request_details(uuid, text, text, text, text, jsonb, text) from public, anon;
revoke execute on function public.apply_request_slot_changes(uuid, jsonb) from public, anon;
revoke execute on function public.get_my_incoming_handraises() from public, anon;
grant execute on function public.update_request_details(uuid, text, text, text, text, jsonb, text) to authenticated, service_role;
grant execute on function public.apply_request_slot_changes(uuid, jsonb) to authenticated, service_role;
grant execute on function public.get_my_incoming_handraises() to authenticated, service_role;
