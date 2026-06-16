-- =============================================================================
-- IK Peer Mocks — Admin panel Step 1: roles + audit log (migration 0024)
--
-- NOTE ON NUMBERING: "next number" — 0023 already exists, so this is 0024.
--
-- DESIGN CHOICE: a single `is_admin` boolean on the existing `learner` table
-- (rather than a separate admin_users table). Everything in the schema is already
-- keyed off learner.id, the resolve-or-create sign-in flow already produces/links
-- exactly one learner row per email, and an own-row SELECT lets a signed-in user
-- read their OWN is_admin cheaply (the server-side gate just checks that flag).
-- A partial index keeps "list admins" fast. Simpler and fully sufficient here.
--
-- Adds: learner.is_admin; a protected-first-admin seed (safe bootstrap);
-- admin_audit_log; and is_admin() helpers. Admin reads happen server-side via the
-- service-role client BEHIND the admin gate — regular-user RLS is NOT broadened.
-- =============================================================================

-- PART A — admin role flag ----------------------------------------------------
alter table learner add column is_admin boolean not null default false;
create index idx_learner_is_admin on learner (id) where is_admin;

-- PART A — seed the protected first admin (safe bootstrap) ---------------------
-- If the learner row exists -> flag it. If not -> create a minimal pending
-- placeholder flagged admin, so when that account signs in the resolve-or-create
-- logic links to it (case-insensitive email match) and they are already admin.
-- Idempotent: re-running just re-asserts the flag.
do $$
declare v_email text := 'new-programs@interviewkickstart.com';
begin
  if exists (select 1 from learner where lower(trim(email)) = v_email) then
    update learner set is_admin = true where lower(trim(email)) = v_email;
  else
    insert into learner (email, status, is_admin) values (v_email, 'unclaimed', true);
  end if;
end $$;

-- PART A — admin audit log ----------------------------------------------------
create table admin_audit_log (
  id                uuid primary key default gen_random_uuid(),
  admin_learner_id  uuid references learner (id),
  action            text not null,
  target_type       text,
  target_id         uuid,
  detail            jsonb,
  created_at        timestamptz not null default now()
);
create index idx_admin_audit_created_at on admin_audit_log (created_at);
create index idx_admin_audit_admin       on admin_audit_log (admin_learner_id);

-- RLS on, NO policy: no anon/authenticated access. The server reads it via the
-- service-role client BEHIND the admin gate, and writes it server-side.
alter table admin_audit_log enable row level security;

-- PART A — helpers usable by RLS/policies and server code ----------------------
-- is_admin(learner_id): true when that learner is an admin. SECURITY DEFINER so
-- it can check any learner regardless of the caller's RLS.
create or replace function public.is_admin(p_learner_id uuid)
returns boolean
language sql security definer set search_path = public stable
as $$
  select coalesce((select is_admin from learner where id = p_learner_id), false);
$$;

-- is_admin_current(): true when the CALLER (auth.uid()) is an admin learner.
create or replace function public.is_admin_current()
returns boolean
language sql security definer set search_path = public stable
as $$
  select coalesce((select is_admin from learner where auth_user_id = auth.uid()), false);
$$;

grant execute on function public.is_admin(uuid) to authenticated;
grant execute on function public.is_admin_current() to authenticated;
