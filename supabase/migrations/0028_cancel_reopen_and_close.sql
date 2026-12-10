-- 0028: Who-cancelled decides whether a request reopens + owner "Close request".
--
-- (1) cancel_session (same signature as 0013): when the REQUEST OWNER cancels a
--     booked mock, the booked window is closed and the request stays as it is
--     (a full request stays closed). When the PARTNER cancels, behaviour is as
--     before: the window is freed and a closed request reopens (if not expired)
--     so the owner can find someone else. Returns by_owner + request_open so the
--     app can word the email.
-- (2) request.closed_by_owner + close_my_request(request): the owner can close
--     any open request (incl. ones with past/upcoming bookings, which can't be
--     deleted). Open windows close, pending invites + raised hands are cancelled
--     (no emails, same as when a request fills). Booked mocks are untouched.
--     Refused while a session on it awaits reconfirmation (that person needs
--     the open windows to pick a new time).
-- (3) Trigger: a request its owner closed never reopens automatically (covers
--     cancel_session, admin cancel, suspend and the leave-the-platform cleanup,
--     which all reopen the other party's closed request).

alter table public.request
  add column if not exists closed_by_owner boolean not null default false;

create or replace function public._keep_owner_closed()
returns trigger
language plpgsql
as $$
begin
  -- A deliberate reopen would also clear closed_by_owner in the same update.
  if old.closed_by_owner and new.closed_by_owner
     and old.status = 'closed' and new.status = 'open' then
    new.status := 'closed';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_request_keep_owner_closed on public.request;
create trigger trg_request_keep_owner_closed
  before update of status on public.request
  for each row execute function public._keep_owner_closed();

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
  v_by_owner boolean;
  v_request_open boolean := false;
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

  v_by_owner := (v_sess.requester_learner_id = v_caller);

  -- Late if the session starts within 24h (covers already-started/past too).
  v_late := v_sess.start_time <= now() + interval '24 hours';

  update session
     set status = 'cancelled',
         cancelled_by_learner_id = v_caller,
         cancel_reason = trim(p_reason),
         cancelled_at = now(),
         cancelled_late = v_late
   where id = v_sess.id;

  -- The booked window: the owner cancelled -> that time is gone (closed);
  -- the partner cancelled -> free it so someone else can book it.
  if v_sess.slot_id is not null then
    select status into v_slot_status from slot where id = v_sess.slot_id for update;
    if v_slot_status = 'booked' then
      update slot
         set status = case when v_by_owner then 'closed' else 'open' end
       where id = v_sess.slot_id;
    end if;
  end if;

  select * into v_req from request where id = v_sess.request_id for update;
  if found then
    -- Only a PARTNER cancel reopens the owner's closed request (still within
    -- its 7 days, and not closed by the owner on purpose).
    if not v_by_owner and v_req.status = 'closed' and not v_req.closed_by_owner
       and v_req.expires_at is not null and v_req.expires_at > now() then
      update request set status = 'open' where id = v_req.id;
      v_req.status := 'open';
    end if;
    v_request_open := (v_req.status = 'open');
  end if;

  return jsonb_build_object(
    'ok', true,
    'cancelled_late', v_late,
    'by_owner', v_by_owner,
    'request_open', v_request_open
  );
end;
$$;

grant execute on function public.cancel_session(uuid, text) to authenticated;

create or replace function public.close_my_request(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_req    request%rowtype;
  v_cancelled int;
begin
  if v_caller is null then
    return jsonb_build_object('ok', false, 'reason', 'no_learner');
  end if;

  select * into v_req from request where id = p_request_id for update;
  if not found or v_req.requester_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_your_request');
  end if;
  if v_req.status <> 'open' then
    return jsonb_build_object('ok', false, 'reason', 'not_open');
  end if;
  if exists (
    select 1 from session
    where request_id = v_req.id and status = 'needs_reconfirmation'
  ) then
    return jsonb_build_object('ok', false, 'reason', 'awaiting_reconfirmation');
  end if;

  update request set status = 'closed', closed_by_owner = true where id = v_req.id;
  update slot set status = 'closed' where request_id = v_req.id and status = 'open';
  update invitation set status = 'cancelled'
   where request_id = v_req.id and status = 'pending';
  get diagnostics v_cancelled = row_count;

  return jsonb_build_object('ok', true, 'invites_cancelled', v_cancelled);
end;
$$;

grant execute on function public.close_my_request(uuid) to authenticated;
