-- =============================================================================
-- IK Peer Mocks — Cap OPEN requests at 3 per learner (migration 0011)
--
-- NOTE ON NUMBERING: requested as "e.g. 0010", but 0010 already exists
-- (0010_request_limit_and_edit.sql). Numbered 0011 to keep ordering clean.
--
-- A learner may have at most 3 requests with status='open' at a time. Enforced
-- by a BEFORE INSERT trigger so it holds regardless of the UI / client used.
-- Only status='open' counts — closed / expired / booked requests don't.
--
-- SECURITY DEFINER + search_path so the count sees all of the requester's rows
-- regardless of RLS. It only ever counts; it never exposes data. Existing
-- request/slot policies and the 0009/0010 functions are unchanged.
-- =============================================================================

create or replace function public.enforce_open_request_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  open_count integer;
begin
  if new.status = 'open' then
    select count(*) into open_count
      from public.request
     where requester_id = new.requester_id
       and status = 'open';

    if open_count >= 3 then
      raise exception 'open_request_limit_reached'
        using hint = 'A learner may have at most 3 open requests at a time.';
    end if;
  end if;

  return new;
end;
$$;

create trigger trg_enforce_open_request_limit
  before insert on public.request
  for each row
  execute function public.enforce_open_request_limit();
