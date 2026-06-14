-- =============================================================================
-- IK Peer Mocks — Consent, code of conduct, privacy modes, delete-my-data (0022)
--
-- NOTE ON NUMBERING: "next number" — 0021 already exists, so this is 0022.
--
-- Adds per-learner consent + participation state, the consent-recording and
-- privacy-mode functions, a server-side consent gate for posting requests, the
-- two account-exit functions (anonymize-and-leave / full-erase), and anonymity
-- in the pre-booking read feeds (board / incoming hand-raises / pending invites).
--
-- COLD-START preserved: imported learners default to consent_status='pending' +
-- participation_mode='named', which still counts as matchable so cold-start
-- invitations can be sent. A learner only becomes NON-matchable when they
-- DECLINE / choose 'none' / delete. Anonymous = matchable but name hidden.
-- =============================================================================

-- PART A — learner consent / participation columns ----------------------------
alter table learner add column consent_status text not null default 'pending'
  check (consent_status in ('pending', 'agreed', 'declined'));
alter table learner add column consent_version text;
alter table learner add column consent_at timestamptz;
alter table learner add column participation_mode text not null default 'named'
  check (participation_mode in ('named', 'anonymous', 'none'));
alter table learner add column anonymized boolean not null default false;
alter table learner add column deleted_at timestamptz;
alter table learner add column launch_notice_seen boolean not null default false;

-- PART C — record consent / set participation mode ----------------------------
-- Used by the first-login consent gate AND the settings toggle. Both 'named' and
-- 'anonymous' mean "participate"; 'anonymous' just hides the name pre-booking.
-- Re-consenting clears a prior decline/anonymize so a learner can rejoin.
create or replace function public.record_consent(p_mode text, p_version text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_caller uuid := (select id from learner where auth_user_id = auth.uid());
begin
  if v_caller is null then return jsonb_build_object('ok', false, 'reason', 'no_learner'); end if;
  if p_mode not in ('named', 'anonymous') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_mode');
  end if;
  update learner set
    consent_status = 'agreed',
    participation_mode = p_mode,
    consent_version = p_version,
    consent_at = now(),
    anonymized = false,
    deleted_at = null
  where id = v_caller;
  return jsonb_build_object('ok', true, 'mode', p_mode);
end; $$;
grant execute on function public.record_consent(text, text) to authenticated;

create or replace function public.dismiss_launch_notice()
returns void
language plpgsql security definer set search_path = public
as $$
declare v_caller uuid := (select id from learner where auth_user_id = auth.uid());
begin
  if v_caller is null then return; end if;
  update learner set launch_notice_seen = true where id = v_caller;
end; $$;
grant execute on function public.dismiss_launch_notice() to authenticated;

-- PART C — server-side consent gate for posting a request ---------------------
-- /request/new inserts client-side, so the gate lives in a BEFORE INSERT trigger
-- (truly server-side; the form catches 'consent_required'). Other participating
-- actions are gated in their server actions via requireConsent().
create or replace function public.enforce_request_consent()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare v_status text; v_mode text;
begin
  select consent_status, participation_mode into v_status, v_mode
    from learner where id = new.requester_id;
  if v_status is distinct from 'agreed' or v_mode not in ('named', 'anonymous') then
    raise exception 'consent_required';
  end if;
  return new;
end; $$;

drop trigger if exists trg_request_consent on request;
create trigger trg_request_consent
  before insert on request
  for each row execute function public.enforce_request_consent();

-- PART E — account exit: shared cleanup + anonymize / full-erase ---------------
-- Cancel the leaver's confirmed upcoming sessions (free the slot, reopen the
-- OTHER party's request so they can rebook), cancel their pending invitations
-- (both directions), and close their own open requests. Returns the cancelled
-- session ids so the server action can email each affected partner.
create or replace function public._leaver_cleanup(p_leaver uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_ids uuid[] := '{}'; r record;
begin
  for r in
    select * from session
    where status = 'scheduled'
      and (requester_learner_id = p_leaver or partner_learner_id = p_leaver)
  loop
    update session set
      status = 'cancelled',
      cancelled_by_learner_id = p_leaver,
      cancel_reason = 'The other participant left IK Peer Mocks.',
      cancelled_at = now()
    where id = r.id;
    if r.slot_id is not null then
      update slot set status = 'open' where id = r.slot_id;
    end if;
    update request set status = 'open'
      where id = r.request_id and status = 'closed'
        and (expires_at is null or expires_at > now());
    v_ids := array_append(v_ids, r.id);
  end loop;

  -- Cancel pending invitations in either direction (uncommitted; no email).
  update invitation set status = 'cancelled'
    where status = 'pending'
      and (inviter_learner_id = p_leaver or invitee_learner_id = p_leaver);

  -- Close the leaver's own open requests + free their open slots.
  update slot set status = 'closed'
    where status = 'open'
      and request_id in (select id from request where requester_id = p_leaver and status = 'open');
  update request set status = 'closed'
    where requester_id = p_leaver and status = 'open';

  return to_jsonb(v_ids);
end; $$;

-- Scrub identifying fields on the learner row (shared by both exits). Keeps the
-- skeleton row so others' past sessions/feedback stay intact, shown as
-- "Former member". Unlinks auth so a future login starts a fresh row.
create or replace function public._scrub_identity(p_learner uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update learner set
    full_name = 'Former member',
    email = 'deleted+' || p_learner::text || '@removed.invalid',
    recent_company = null, recent_title = null,
    target_companies = null, tech_stack = null, education = null,
    li_headline = null, li_current_title = null, li_current_company = null,
    li_skills = null, li_experience = null, li_education = null,
    normalized_profile = null, normalized_at = null,
    auth_user_id = null
  where id = p_learner;
end; $$;

-- Anonymize-and-leave: keep a skeleton row, scrub identity, remove from matching.
create or replace function public.delete_account_anonymize()
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_caller uuid := (select id from learner where auth_user_id = auth.uid()); v_sessions jsonb;
begin
  if v_caller is null then return jsonb_build_object('ok', false, 'reason', 'no_learner'); end if;
  v_sessions := _leaver_cleanup(v_caller);
  update learner set
    anonymized = true, participation_mode = 'none', consent_status = 'declined', deleted_at = now()
  where id = v_caller;
  perform _scrub_identity(v_caller);
  return jsonb_build_object('ok', true, 'cancelled_sessions', v_sessions, 'leaver', v_caller);
end; $$;
grant execute on function public.delete_account_anonymize() to authenticated;

-- Full-erase: like anonymize, PLUS delete the learner's satellite personal rows
-- (profile, reliability) and scrub their requests' free-text. NOTE: the learner
-- row itself cannot be hard-deleted — sessions/feedback/invitations owned by
-- OTHER people reference it — so for shared data we anonymize-in-place rather
-- than true-delete, to avoid destroying the other person's record.
create or replace function public.erase_account_full()
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_caller uuid := (select id from learner where auth_user_id = auth.uid()); v_sessions jsonb;
begin
  if v_caller is null then return jsonb_build_object('ok', false, 'reason', 'no_learner'); end if;
  v_sessions := _leaver_cleanup(v_caller);

  -- Delete satellite personal data (safe — these are the leaver's own rows).
  delete from profile where learner_id = v_caller;
  delete from reliability where learner_id = v_caller;

  -- Scrub free-text on the leaver's own requests (kept closed; may be referenced
  -- by a cancelled invitation/session, so we scrub rather than delete).
  update request set topic = 'Removed', description = null, target_company = null
    where requester_id = v_caller;

  update learner set
    anonymized = true, participation_mode = 'none', consent_status = 'declined', deleted_at = now()
  where id = v_caller;
  perform _scrub_identity(v_caller);
  return jsonb_build_object('ok', true, 'cancelled_sessions', v_sessions, 'leaver', v_caller);
end; $$;
grant execute on function public.erase_account_full() to authenticated;

-- PART D — anonymity in the pre-booking read feeds ----------------------------
-- Display rule (mirrors lib/display-name.ts): a learner in participation_mode
-- 'anonymous' is shown to OTHERS as 'IK Learner' until a session is booked.

-- Open Requests board: hide anonymous requesters' names; exclude requesters who
-- have left / declined / been removed.
create or replace function public.get_open_board()
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_caller  uuid := (select id from learner where auth_user_id = auth.uid());
  v_country text;
begin
  if v_caller is null then return '[]'::jsonb; end if;
  select country into v_country from learner where id = v_caller;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'request_id', r.id,
        'topic', r.topic,
        'role_domain', r.role_domain,
        'level', r.level,
        'interview_types', r.interview_types,
        'description', r.description,
        'requester_name', case when rl.participation_mode = 'anonymous' then 'IK Learner' else rl.full_name end,
        'already_pending', exists (
          select 1 from invitation i
          where i.request_id = r.id
            and (i.inviter_learner_id = v_caller or i.invitee_learner_id = v_caller)
            and i.status in ('pending', 'accepted')
        ),
        'previously_declined', exists (
          select 1 from invitation i
          where i.request_id = r.id and i.invitee_learner_id = v_caller and i.status = 'declined'
        ),
        'slots', coalesce((
          select jsonb_agg(
            jsonb_build_object('id', s.id, 'start_time', s.start_time, 'end_time', s.end_time)
            order by s.start_time
          )
          from slot s
          where s.request_id = r.id and s.status = 'open' and s.start_time > now()
        ), '[]'::jsonb)
      )
      order by r.created_at desc
    )
    from request r
    join learner rl on rl.id = r.requester_id
    where r.status = 'open'
      and r.requester_id <> v_caller
      and rl.deleted_at is null
      and rl.participation_mode in ('named', 'anonymous')
      and rl.consent_status <> 'declined'
      and (r.expires_at is null or r.expires_at > now())
      and (r.cross_country_ok = true or rl.country is not distinct from v_country)
      and (select count(*) from session se where se.request_id = r.id and se.status = 'scheduled') < r.max_sessions
      and exists (select 1 from slot s where s.request_id = r.id and s.status = 'open' and s.start_time > now())
  ), '[]'::jsonb);
end; $$;
grant execute on function public.get_open_board() to authenticated;

-- Incoming hand-raises: hide an anonymous volunteer's name (pre-confirm).
create or replace function public.get_my_incoming_handraises()
returns jsonb
language plpgsql security definer set search_path = public
as $$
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
        'proposed_start', s.start_time,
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
end; $$;
grant execute on function public.get_my_incoming_handraises() to authenticated;

-- Pending invitations: hide an anonymous inviter's name (pre-booking).
create or replace function public.get_my_pending_invitations()
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_caller uuid := (select id from learner where auth_user_id = auth.uid());
begin
  if v_caller is null then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'invitation_id', i.id,
        'request_id', r.id,
        'inviter_name', case when inv.participation_mode = 'anonymous' then 'IK Learner' else inv.full_name end,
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
    where i.invitee_learner_id = v_caller
      and i.status = 'pending'
      and i.origin = 'requester_invite'
  ), '[]'::jsonb);
end; $$;
grant execute on function public.get_my_pending_invitations() to authenticated;
