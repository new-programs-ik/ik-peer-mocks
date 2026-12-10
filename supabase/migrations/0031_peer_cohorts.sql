-- 0031: Peer cohorts + invite links (spec 2026-12-11).
-- Admins create a cohort with a join code; joining sets learner.peer_cohort_id.
-- Members can email invites (logged in peer_cohort_invite for the daily limit).
-- Not editable by learners directly (0030's column grants don't include the new
-- columns); joining goes through join_cohort(). The legacy learner.cohort text
-- column from the onboarding import is unrelated.

create table if not exists public.peer_cohort (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  join_code text not null unique,
  link_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by_learner_id uuid references public.learner(id) on delete set null
);

alter table public.learner
  add column if not exists peer_cohort_id uuid references public.peer_cohort(id) on delete set null,
  add column if not exists peer_cohort_joined_at timestamptz,
  add column if not exists invited_by_learner_id uuid references public.learner(id) on delete set null;

create index if not exists learner_peer_cohort_idx
  on public.learner (peer_cohort_id) where peer_cohort_id is not null;

alter table public.peer_cohort enable row level security;
drop policy if exists peer_cohort_select_member on public.peer_cohort;
create policy peer_cohort_select_member on public.peer_cohort
  for select
  using (id = (select peer_cohort_id from public.learner where auth_user_id = auth.uid()));

create table if not exists public.peer_cohort_invite (
  id uuid primary key default gen_random_uuid(),
  peer_cohort_id uuid not null references public.peer_cohort(id) on delete cascade,
  inviter_learner_id uuid not null references public.learner(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);
create index if not exists peer_cohort_invite_inviter_idx
  on public.peer_cohort_invite (inviter_learner_id, created_at);
alter table public.peer_cohort_invite enable row level security; -- no policies: service role only

create or replace function public.join_cohort(p_code text, p_by uuid, p_move boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me     learner%rowtype;
  v_cohort peer_cohort%rowtype;
  v_current_name text;
  v_by uuid;
begin
  select * into v_me from learner where auth_user_id = auth.uid();
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_learner');
  end if;
  if v_me.deleted_at is not null or coalesce(v_me.suspended, false) then
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;

  select * into v_cohort from peer_cohort where join_code = upper(trim(p_code));
  if not found or not v_cohort.link_active then
    return jsonb_build_object('ok', false, 'reason', 'inactive');
  end if;

  if v_me.peer_cohort_id = v_cohort.id then
    return jsonb_build_object('ok', false, 'reason', 'already_member', 'cohort_name', v_cohort.name);
  end if;
  if v_me.peer_cohort_id is not null and not coalesce(p_move, false) then
    select name into v_current_name from peer_cohort where id = v_me.peer_cohort_id;
    return jsonb_build_object('ok', false, 'reason', 'needs_move',
                              'current_name', v_current_name, 'cohort_name', v_cohort.name);
  end if;

  -- Only a member of the SAME cohort (not the joiner) counts as the inviter.
  if p_by is not null and p_by <> v_me.id
     and exists (select 1 from learner where id = p_by and peer_cohort_id = v_cohort.id) then
    v_by := p_by;
  end if;

  update learner
     set peer_cohort_id = v_cohort.id,
         peer_cohort_joined_at = now(),
         invited_by_learner_id = v_by
   where id = v_me.id;

  return jsonb_build_object('ok', true, 'cohort_name', v_cohort.name);
end;
$$;

grant execute on function public.join_cohort(text, uuid, boolean) to authenticated;
