-- 0029: Pilot partners + private "was this partner useful?" checks.
--
-- (1) learner.pilot_partner (+ when / by whom): IK admins hand-pick trusted
--     learners per domain. Matching shows up to 3 relevant pilot partners first
--     in each batch of suggestions, with a badge. Set from the admin panel
--     (service-role behind the admin gate, audit-logged) — no learner can set it.
-- (2) partner_review: after a COMPLETED mock each participant can say privately
--     whether the other person was useful to practise with (+ reasons and an
--     optional "don't suggest them to me again"). Only the reviewer can read
--     their own row (RLS); the partner never sees it. Admins read it via the
--     service-role client. Matching uses it: a "don't suggest again" removes the
--     pair from each other's suggestions; repeated "not useful" lowers someone
--     in suggestions and flags them for admin review.

alter table public.learner
  add column if not exists pilot_partner boolean not null default false,
  add column if not exists pilot_partner_at timestamptz,
  add column if not exists pilot_partner_by_learner_id uuid references public.learner(id) on delete set null;

create index if not exists learner_pilot_partner_idx
  on public.learner (pilot_partner) where pilot_partner;

create table if not exists public.partner_review (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.session(id) on delete cascade,
  reviewer_learner_id uuid not null references public.learner(id) on delete cascade,
  partner_learner_id uuid not null references public.learner(id) on delete cascade,
  useful boolean not null,
  reasons text[] not null default '{}',
  dont_match_again boolean not null default false,
  created_at timestamptz not null default now(),
  constraint partner_review_one_per_reviewer unique (session_id, reviewer_learner_id),
  constraint partner_review_reasons_chk check (
    reasons <@ array['not_prepared', 'wrong_level_or_role', 'no_useful_feedback', 'unprofessional', 'other']::text[]
  )
);

create index if not exists partner_review_partner_idx on public.partner_review (partner_learner_id);
create index if not exists partner_review_reviewer_idx on public.partner_review (reviewer_learner_id);

alter table public.partner_review enable row level security;

drop policy if exists partner_review_select_own on public.partner_review;
create policy partner_review_select_own on public.partner_review
  for select
  using (reviewer_learner_id = (select id from public.learner where auth_user_id = auth.uid()));
-- No insert/update/delete policies: writes go through submit_partner_review.

create or replace function public.submit_partner_review(
  p_session_id uuid,
  p_useful boolean,
  p_reasons text[],
  p_dont_match_again boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_caller uuid := (select id from learner where auth_user_id = auth.uid());
  v_sess   session%rowtype;
  v_partner uuid;
  v_reasons text[];
begin
  if v_caller is null then
    return jsonb_build_object('ok', false, 'reason', 'no_learner');
  end if;
  if p_useful is null then
    return jsonb_build_object('ok', false, 'reason', 'answer_required');
  end if;

  select * into v_sess from session where id = p_session_id;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  if v_sess.requester_learner_id <> v_caller and v_sess.partner_learner_id <> v_caller then
    return jsonb_build_object('ok', false, 'reason', 'not_your_session');
  end if;
  if v_sess.status <> 'completed' then
    return jsonb_build_object('ok', false, 'reason', 'not_completed');
  end if;

  v_partner := case when v_sess.requester_learner_id = v_caller
                    then v_sess.partner_learner_id else v_sess.requester_learner_id end;

  -- Reasons + "don't suggest again" only make sense for a "not useful" answer;
  -- unknown reason codes are dropped rather than rejected.
  if p_useful then
    v_reasons := '{}';
  else
    select coalesce(array_agg(distinct r), '{}') into v_reasons
      from unnest(coalesce(p_reasons, '{}')) as r
     where r in ('not_prepared', 'wrong_level_or_role', 'no_useful_feedback', 'unprofessional', 'other');
  end if;

  begin
    insert into partner_review (session_id, reviewer_learner_id, partner_learner_id, useful, reasons, dont_match_again)
    values (p_session_id, v_caller, v_partner, p_useful, v_reasons,
            (not p_useful) and coalesce(p_dont_match_again, false));
  exception when unique_violation then
    return jsonb_build_object('ok', false, 'reason', 'already_answered');
  end;

  return jsonb_build_object('ok', true);
end;
$$;

grant execute on function public.submit_partner_review(uuid, boolean, text[], boolean) to authenticated;
