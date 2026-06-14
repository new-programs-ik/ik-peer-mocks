-- =============================================================================
-- IK Peer Mocks — Feedback Polish agent (Agent 3): feedback flow (migration 0020)
--
-- NOTE ON NUMBERING: "next number" — 0019 already exists, so this is 0020.
--
-- Reconciles the feedback table (0001 had giver_id/receiver_id/rubric_scores/
-- raw_text) into the structured-rubric + AI-polish shape: a 1-5 rating + four
-- written fields (strengths/improvements/advice/overall), an AI-polished
-- version, and polish metadata. One feedback per reviewer per session.
--
-- Adds: reviewer-or-recipient RLS SELECT; a SECURITY DEFINER submit function
-- (saves the raw feedback FIRST — polishing happens after, in the app, so a
-- slow/failed AI call can never block or lose feedback); read functions for the
-- session detail page and an "awaiting your feedback" list.
-- =============================================================================

-- PART A — reconcile the feedback table ---------------------------------------
-- Rename the party columns to the new convention; rename submitted_at.
alter table feedback rename column giver_id to reviewer_learner_id;
alter table feedback rename column receiver_id to recipient_learner_id;
alter table feedback rename column submitted_at to created_at;

-- Drop the superseded free-form columns (replaced by the structured fields +
-- rating below). `flagged` is kept as forward-prep for the Moderation agent.
alter table feedback drop column rubric_scores;
alter table feedback drop column raw_text;

-- Structured rubric + written fields + AI-polish metadata.
alter table feedback add column rating integer;
alter table feedback add column raw_strengths text;
alter table feedback add column raw_improvements text;
alter table feedback add column raw_advice text;
alter table feedback add column raw_overall text;
alter table feedback add column polish_status text;
alter table feedback add column ai_model text;
alter table feedback add column ai_prompt_version text;

alter table feedback add constraint feedback_rating_chk check (rating between 1 and 5);
alter table feedback add constraint feedback_polish_status_chk
  check (polish_status is null or polish_status in ('ai', 'fallback'));

-- One feedback per reviewer per session.
alter table feedback add constraint feedback_session_reviewer_uniq
  unique (session_id, reviewer_learner_id);

-- PART A — RLS: a learner may READ feedback they wrote OR received -------------
-- (Inserts go through submit_feedback (SECURITY DEFINER); the app's polish
-- UPDATE runs under the service-role admin client, so no write policy here.)
create policy "feedback_select_party" on feedback
  for select
  using (
    exists (
      select 1 from learner l
      where l.auth_user_id = auth.uid()
        and l.id in (feedback.reviewer_learner_id, feedback.recipient_learner_id)
    )
  );

-- PART C — submit_feedback: SAVE the raw feedback first ------------------------
-- Caller (reviewer) is resolved from auth.uid(). Requires the session is
-- completed and the caller is a participant; recipient = the OTHER participant.
-- One per reviewer per session (the unique constraint backstops a race).
-- polished_text is left null here — the app polishes after this commits.
create or replace function public.submit_feedback(
  p_session_id uuid,
  p_rating integer,
  p_strengths text,
  p_improvements text,
  p_advice text,
  p_overall text
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_se session%rowtype; v_req request%rowtype; v_recipient uuid; v_id uuid;
begin
  if v_caller is null then return jsonb_build_object('ok', false, 'reason', 'no_learner'); end if;
  if p_rating is null or p_rating < 1 or p_rating > 5 then
    return jsonb_build_object('ok', false, 'reason', 'invalid_rating');
  end if;

  select * into v_se from session where id = p_session_id;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if v_se.requester_learner_id <> v_caller and v_se.partner_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_your_session');
  end if;
  if v_se.status <> 'completed' then
    return jsonb_build_object('ok', false, 'reason', 'not_completed');
  end if;

  if exists (
    select 1 from feedback
    where session_id = p_session_id and reviewer_learner_id = v_caller
  ) then
    return jsonb_build_object('ok', false, 'reason', 'already_submitted');
  end if;

  v_recipient := case when v_se.requester_learner_id = v_caller
    then v_se.partner_learner_id else v_se.requester_learner_id end;

  select * into v_req from request where id = v_se.request_id;

  insert into feedback (
    session_id, reviewer_learner_id, recipient_learner_id, rating,
    raw_strengths, raw_improvements, raw_advice, raw_overall
  ) values (
    p_session_id, v_caller, v_recipient, p_rating,
    p_strengths, p_improvements, p_advice, p_overall
  )
  returning id into v_id;

  return jsonb_build_object(
    'ok', true,
    'feedback_id', v_id,
    'recipient_id', v_recipient,
    'topic', v_req.topic,
    'interview_types', v_req.interview_types
  );
end; $$;
grant execute on function public.submit_feedback(uuid, integer, text, text, text, text) to authenticated;

-- PART D — get_session_feedback: the detail page's feedback view ---------------
-- Returns whether the caller can still leave feedback, whether they already
-- did, and the feedback addressed TO the caller (with the reviewer's name,
-- which RLS can't surface). Raw fields are returned separately from the polished
-- text so the UI can isolate the raw display for future moderation gating.
create or replace function public.get_session_feedback(p_session_id uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_se session%rowtype; v_fb feedback%rowtype; v_received jsonb;
begin
  if v_caller is null then return null; end if;
  select * into v_se from session where id = p_session_id;
  if not found then return null; end if;
  if v_se.requester_learner_id <> v_caller and v_se.partner_learner_id <> v_caller then
    return null;
  end if;

  -- Feedback addressed to the caller (from the other participant).
  select * into v_fb from feedback
    where session_id = p_session_id and recipient_learner_id = v_caller;
  if found then
    v_received := jsonb_build_object(
      'rating', v_fb.rating,
      'raw_strengths', v_fb.raw_strengths,
      'raw_improvements', v_fb.raw_improvements,
      'raw_advice', v_fb.raw_advice,
      'raw_overall', v_fb.raw_overall,
      'polished_text', v_fb.polished_text,
      'polish_status', v_fb.polish_status,
      'reviewer_name', (select full_name from learner where id = v_fb.reviewer_learner_id)
    );
  else
    v_received := null;
  end if;

  return jsonb_build_object(
    'status', v_se.status,
    'can_leave', (
      v_se.status = 'completed'
      and not exists (
        select 1 from feedback
        where session_id = p_session_id and reviewer_learner_id = v_caller
      )
    ),
    'i_left_feedback', exists (
      select 1 from feedback
      where session_id = p_session_id and reviewer_learner_id = v_caller
    ),
    'received', v_received
  );
end; $$;
grant execute on function public.get_session_feedback(uuid) to authenticated;

-- PART D — get_my_completed_sessions: history + "awaiting your feedback" -------
create or replace function public.get_my_completed_sessions()
returns table (
  session_id uuid,
  topic text,
  start_time timestamptz,
  end_time timestamptz,
  status text,
  other_name text,
  i_left_feedback boolean,
  feedback_for_me_exists boolean
)
language plpgsql security definer set search_path = public
as $$
declare v_caller uuid := (select id from learner where auth_user_id = auth.uid());
begin
  if v_caller is null then return; end if;
  return query
    select
      s.id,
      r.topic,
      s.start_time,
      s.end_time,
      s.status,
      (select full_name from learner where id =
        case when s.requester_learner_id = v_caller then s.partner_learner_id
             else s.requester_learner_id end) as other_name,
      exists (select 1 from feedback f
        where f.session_id = s.id and f.reviewer_learner_id = v_caller) as i_left_feedback,
      exists (select 1 from feedback f
        where f.session_id = s.id and f.recipient_learner_id = v_caller) as feedback_for_me_exists
    from session s
    join request r on r.id = s.request_id
    where s.status in ('completed', 'no_show')
      and (s.requester_learner_id = v_caller or s.partner_learner_id = v_caller)
    order by s.end_time desc;
end; $$;
grant execute on function public.get_my_completed_sessions() to authenticated;
