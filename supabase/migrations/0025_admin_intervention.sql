-- =============================================================================
-- IK Peer Mocks — Admin panel Step 2: intervention powers (migration 0025)
--
-- NOTE ON NUMBERING: "next number" — 0024 already exists, so this is 0025.
--
-- HIGHEST-RISK migration. Every admin function: is gated server-side
-- (caller must be is_admin), enforces guardrails (the protected first admin
-- new-programs@interviewkickstart.com can never be suspended/removed; an admin
-- can't target themselves; never remove the last admin), and REUSES the existing
-- safe building blocks — the same cancellation steps as cancel_session, the
-- existing _leaver_cleanup + _scrub_identity deletion helpers, and the existing
-- recompute_reliability. It does NOT change matching/booking/atomic logic or the
-- self-service consent/deletion functions' internals — it only adds admin-
-- authorised counterparts and CALLS the shared helpers.
--
-- admin_audit_log.action is free text (no CHECK), so the new action strings
-- ('admin_cancel_session','suspend_user','unsuspend_user','remove_user_anonymize',
-- 'remove_user_erase','resolve_dispute') need no schema change — they're written
-- by the server actions.
-- =============================================================================

-- PART A — soft, reversible suspension fields ---------------------------------
alter table learner add column suspended boolean not null default false;
alter table learner add column suspended_at timestamptz;
alter table learner add column suspended_reason text;
alter table learner add column suspended_by_learner_id uuid references learner (id);

-- A suspended learner can still log in but is blocked from posting requests.
-- (Other participating actions are gated in the server actions via requireConsent,
-- which now also checks suspension.) Separate trigger so the consent trigger's
-- internals are untouched.
create or replace function public.enforce_request_not_suspended()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if coalesce((select suspended from learner where id = new.requester_id), false) then
    raise exception 'account_suspended';
  end if;
  return new;
end; $$;

drop trigger if exists trg_request_not_suspended on request;
create trigger trg_request_not_suspended
  before insert on request
  for each row execute function public.enforce_request_not_suspended();

-- Shared admin-gate snippet is inlined per function (resolves caller -> learner,
-- checks is_admin). The protected first admin:
--   lower(trim(email)) = 'new-programs@interviewkickstart.com'

-- PART B — admin_cancel_session (same atomic cancel as cancel_session) ---------
create or replace function public.admin_cancel_session(p_session_id uuid, p_reason text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_admin uuid := (select id from learner where auth_user_id = auth.uid());
  v_sess session%rowtype; v_req request%rowtype; v_slot_status text; v_late boolean;
begin
  if v_admin is null or not public.is_admin(v_admin) then
    return jsonb_build_object('ok', false, 'reason', 'not_authorized');
  end if;
  if p_reason is null or length(trim(p_reason)) < 1 then
    return jsonb_build_object('ok', false, 'reason', 'reason_required');
  end if;

  select * into v_sess from session where id = p_session_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_cancellable'); end if;
  if v_sess.status <> 'scheduled' then return jsonb_build_object('ok', false, 'reason', 'not_cancellable'); end if;

  v_late := v_sess.start_time <= now() + interval '24 hours';
  update session
     set status = 'cancelled',
         cancelled_by_learner_id = v_admin,
         cancel_reason = 'Cancelled by an administrator: ' || trim(p_reason),
         cancelled_at = now(),
         cancelled_late = v_late
   where id = v_sess.id;

  if v_sess.slot_id is not null then
    select status into v_slot_status from slot where id = v_sess.slot_id for update;
    if v_slot_status = 'booked' then update slot set status = 'open' where id = v_sess.slot_id; end if;
  end if;

  select * into v_req from request where id = v_sess.request_id for update;
  if found and v_req.status = 'closed' and v_req.expires_at is not null and v_req.expires_at > now() then
    update request set status = 'open' where id = v_req.id;
  end if;

  return jsonb_build_object(
    'ok', true,
    'requester', v_sess.requester_learner_id,
    'partner', v_sess.partner_learner_id
  );
end; $$;
grant execute on function public.admin_cancel_session(uuid, text) to authenticated;

-- PART C — suspend / unsuspend ------------------------------------------------
create or replace function public.suspend_user(p_target uuid, p_reason text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_admin uuid := (select id from learner where auth_user_id = auth.uid());
  v_email text; v_suspended boolean; v_ids uuid[] := '{}'; r record;
begin
  if v_admin is null or not public.is_admin(v_admin) then
    return jsonb_build_object('ok', false, 'reason', 'not_authorized');
  end if;
  if p_reason is null or length(trim(p_reason)) < 1 then
    return jsonb_build_object('ok', false, 'reason', 'reason_required');
  end if;
  select lower(trim(email)), suspended into v_email, v_suspended from learner where id = p_target;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if v_email = 'new-programs@interviewkickstart.com' then return jsonb_build_object('ok', false, 'reason', 'protected_admin'); end if;
  if p_target = v_admin then return jsonb_build_object('ok', false, 'reason', 'cannot_target_self'); end if;
  if v_suspended then return jsonb_build_object('ok', false, 'reason', 'already_suspended'); end if;

  -- Cancel their upcoming scheduled sessions (same atomic steps; admin-attributed)
  -- so a suspended user holds no bookings; free slot + reopen the other's request.
  for r in select * from session
           where status = 'scheduled' and (requester_learner_id = p_target or partner_learner_id = p_target)
  loop
    update session set status = 'cancelled', cancelled_by_learner_id = v_admin,
      cancel_reason = 'An administrator suspended a participant.', cancelled_at = now(),
      cancelled_late = (r.start_time <= now() + interval '24 hours')
     where id = r.id;
    if r.slot_id is not null then update slot set status = 'open' where id = r.slot_id; end if;
    update request set status = 'open'
      where id = r.request_id and status = 'closed' and (expires_at is null or expires_at > now());
    v_ids := array_append(v_ids, r.id);
  end loop;

  -- Cancel pending invitations both directions (so no new booking forms while
  -- suspended). Their open requests are left intact for a later unsuspend.
  update invitation set status = 'cancelled'
    where status = 'pending' and (inviter_learner_id = p_target or invitee_learner_id = p_target);

  update learner set suspended = true, suspended_at = now(),
    suspended_reason = p_reason, suspended_by_learner_id = v_admin
   where id = p_target;

  return jsonb_build_object('ok', true, 'cancelled_sessions', to_jsonb(v_ids), 'target', p_target);
end; $$;
grant execute on function public.suspend_user(uuid, text) to authenticated;

create or replace function public.unsuspend_user(p_target uuid)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare v_admin uuid := (select id from learner where auth_user_id = auth.uid());
begin
  if v_admin is null or not public.is_admin(v_admin) then
    return jsonb_build_object('ok', false, 'reason', 'not_authorized');
  end if;
  update learner set suspended = false, suspended_at = null,
    suspended_reason = null, suspended_by_learner_id = null
   where id = p_target;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  return jsonb_build_object('ok', true, 'target', p_target);
end; $$;
grant execute on function public.unsuspend_user(uuid) to authenticated;

-- PART D — remove user (reuses the EXISTING _leaver_cleanup + _scrub_identity) -
create or replace function public.admin_remove_user_anonymize(p_target uuid, p_reason text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_admin uuid := (select id from learner where auth_user_id = auth.uid());
  v_email text; v_is_admin boolean; v_admins integer; v_sessions jsonb;
begin
  if v_admin is null or not public.is_admin(v_admin) then return jsonb_build_object('ok', false, 'reason', 'not_authorized'); end if;
  if p_reason is null or length(trim(p_reason)) < 1 then return jsonb_build_object('ok', false, 'reason', 'reason_required'); end if;
  select lower(trim(email)), is_admin into v_email, v_is_admin from learner where id = p_target;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if v_email = 'new-programs@interviewkickstart.com' then return jsonb_build_object('ok', false, 'reason', 'protected_admin'); end if;
  if p_target = v_admin then return jsonb_build_object('ok', false, 'reason', 'cannot_target_self'); end if;
  if v_is_admin then
    select count(*) into v_admins from learner where is_admin;
    if v_admins <= 1 then return jsonb_build_object('ok', false, 'reason', 'last_admin'); end if;
  end if;

  v_sessions := public._leaver_cleanup(p_target);
  update learner set anonymized = true, participation_mode = 'none', consent_status = 'declined',
    deleted_at = now(), is_admin = false
   where id = p_target;
  perform public._scrub_identity(p_target);
  return jsonb_build_object('ok', true, 'cancelled_sessions', v_sessions, 'target', p_target);
end; $$;
grant execute on function public.admin_remove_user_anonymize(uuid, text) to authenticated;

create or replace function public.admin_remove_user_erase(p_target uuid, p_reason text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_admin uuid := (select id from learner where auth_user_id = auth.uid());
  v_email text; v_is_admin boolean; v_admins integer; v_sessions jsonb;
begin
  if v_admin is null or not public.is_admin(v_admin) then return jsonb_build_object('ok', false, 'reason', 'not_authorized'); end if;
  if p_reason is null or length(trim(p_reason)) < 1 then return jsonb_build_object('ok', false, 'reason', 'reason_required'); end if;
  select lower(trim(email)), is_admin into v_email, v_is_admin from learner where id = p_target;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if v_email = 'new-programs@interviewkickstart.com' then return jsonb_build_object('ok', false, 'reason', 'protected_admin'); end if;
  if p_target = v_admin then return jsonb_build_object('ok', false, 'reason', 'cannot_target_self'); end if;
  if v_is_admin then
    select count(*) into v_admins from learner where is_admin;
    if v_admins <= 1 then return jsonb_build_object('ok', false, 'reason', 'last_admin'); end if;
  end if;

  v_sessions := public._leaver_cleanup(p_target);
  delete from profile where learner_id = p_target;
  delete from reliability where learner_id = p_target;
  update request set topic = 'Removed', description = null, target_company = null where requester_id = p_target;
  update learner set anonymized = true, participation_mode = 'none', consent_status = 'declined',
    deleted_at = now(), is_admin = false
   where id = p_target;
  perform public._scrub_identity(p_target);
  return jsonb_build_object('ok', true, 'cancelled_sessions', v_sessions, 'target', p_target);
end; $$;
grant execute on function public.admin_remove_user_erase(uuid, text) to authenticated;

-- PART E — resolve a disputed no-show (reuses recompute_reliability) -----------
create or replace function public.resolve_dispute(
  p_session_id uuid, p_decision text, p_no_show uuid, p_reason text
) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_admin uuid := (select id from learner where auth_user_id = auth.uid());
  v_se session%rowtype;
begin
  if v_admin is null or not public.is_admin(v_admin) then return jsonb_build_object('ok', false, 'reason', 'not_authorized'); end if;
  if p_reason is null or length(trim(p_reason)) < 1 then return jsonb_build_object('ok', false, 'reason', 'reason_required'); end if;
  if p_decision not in ('no_show', 'no_fault') then return jsonb_build_object('ok', false, 'reason', 'invalid_decision'); end if;

  select * into v_se from session where id = p_session_id for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'not_found'); end if;
  if not v_se.outcome_disputed then return jsonb_build_object('ok', false, 'reason', 'not_disputed'); end if;

  if p_decision = 'no_show' then
    if p_no_show is null or p_no_show not in (v_se.requester_learner_id, v_se.partner_learner_id) then
      return jsonb_build_object('ok', false, 'reason', 'invalid_participant');
    end if;
    update session set status = 'no_show', no_show_learner_id = p_no_show,
      outcome_disputed = false, outcome_reported_by_learner_id = v_admin, outcome_note = trim(p_reason)
     where id = v_se.id;
  else -- no_fault
    update session set status = 'completed', no_show_learner_id = null,
      outcome_disputed = false, outcome_reported_by_learner_id = v_admin, outcome_note = trim(p_reason)
     where id = v_se.id;
  end if;

  perform public.recompute_reliability(v_se.requester_learner_id);
  perform public.recompute_reliability(v_se.partner_learner_id);
  return jsonb_build_object('ok', true);
end; $$;
grant execute on function public.resolve_dispute(uuid, text, uuid, text) to authenticated;
