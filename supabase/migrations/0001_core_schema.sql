-- =============================================================================
-- IK Peer Mocks — Core schema (migration 0001)
-- Implements the full data model from Section 14 of the Build Brief.
--
-- Conventions:
--   * snake_case table and column names
--   * all timestamps are timestamptz (UTC); created_at defaults to now()
--   * uuid primary keys via gen_random_uuid() (built into Supabase/Postgres)
--
-- SECURITY / PRIVACY:
--   * Row Level Security (RLS) is enabled on EVERY table.
--   * Policies exist ONLY for learner, profile, reliability (a signed-in user
--     can read/update only their own rows). Every other table is RLS-enabled
--     with NO policies, which locks it down to client access entirely; the
--     server (service-role key) bypasses RLS and is the only thing that touches
--     those tables until we add their feature-specific policies later.
--   * The sensitive bucket-(B) fields from the brief — salary, US work
--     authorization, gender, race, veteran status — are DELIBERATELY ABSENT.
--     They must never exist in this database.
-- =============================================================================


-- -----------------------------------------------------------------------------
-- learner: the core person record. Holds every profile/matching field plus the
-- nullable LinkedIn-enrichment (li_*) fields. auth_user_id links the row to a
-- signed-in account and stays NULL until the learner claims it.
-- -----------------------------------------------------------------------------
create table learner (
  id                      uuid primary key default gen_random_uuid(),
  auth_user_id            uuid unique references auth.users (id),

  -- identity / cohort
  email                   text not null,
  full_name               text,
  cohort                  text,
  country                 text,
  timezone                text,

  -- prep / language
  weekly_hours            text,
  primary_language        text,
  language_skill          integer,
  total_experience_years  integer,

  -- domains
  primary_domain          text,
  primary_domain_years    integer,
  secondary_domain        text,
  wants_switch            boolean,
  target_domain           text,
  education               text,   -- Section 6 bucket (A); not drawn in the §14 ERD
  role_domain             text,   -- Section 6 bucket (A); not drawn in the §14 ERD

  -- most recent role
  recent_company          text,
  recent_title            text,
  recent_level            text,

  -- free-form / matching aids
  tech_stack              jsonb,
  linkedin_url            text,
  employment_status       text,
  target_companies        jsonb,
  availability            jsonb,
  cross_country_ok        boolean not null default false,
  promo_consent           boolean not null default false,

  -- lifecycle: 'unclaimed' | 'active' | 'cooldown'
  status                  text not null default 'unclaimed',

  -- LinkedIn enrichment (best-effort, all nullable)
  li_headline             text,
  li_current_title        text,
  li_current_company      text,
  li_experience           jsonb,
  li_skills               jsonb,
  li_education            jsonb,
  enriched_at             timestamptz,

  created_at              timestamptz not null default now()
);


-- -----------------------------------------------------------------------------
-- profile: one-to-one extension of learner. Quiz results + interview status.
-- -----------------------------------------------------------------------------
create table profile (
  learner_id        uuid primary key references learner (id) on delete cascade,
  quiz_results      jsonb,
  interview_status  text
);


-- -----------------------------------------------------------------------------
-- reliability: one-to-one reputation record for a learner.
-- -----------------------------------------------------------------------------
create table reliability (
  learner_id         uuid primary key references learner (id) on delete cascade,
  reliability_score  real,
  helpfulness_score  real,
  total_sessions     integer not null default 0,
  no_show_count      integer not null default 0,
  last_updated       timestamptz not null default now()
);


-- -----------------------------------------------------------------------------
-- request: a learner's request to practice a mock interview.
-- -----------------------------------------------------------------------------
create table request (
  id                uuid primary key default gen_random_uuid(),
  requester_id      uuid not null references learner (id),
  topic             text,
  role_domain       text,
  target_company    text,
  level             text,
  interview_types   jsonb,
  cross_country_ok  boolean not null default false,
  status            text,
  created_at        timestamptz not null default now(),
  expires_at        timestamptz
);


-- -----------------------------------------------------------------------------
-- slot: a preferred time window attached to a request.
-- -----------------------------------------------------------------------------
create table slot (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null references request (id) on delete cascade,
  start_time  timestamptz not null,
  end_time    timestamptz not null,
  status      text
);


-- -----------------------------------------------------------------------------
-- invitation: an invite to a specific learner generated from a request.
-- -----------------------------------------------------------------------------
create table invitation (
  id            uuid primary key default gen_random_uuid(),
  request_id    uuid not null references request (id) on delete cascade,
  invitee_id    uuid not null references learner (id),
  status        text,
  round_number  integer,
  expires_at    timestamptz
);


-- -----------------------------------------------------------------------------
-- session: a confirmed, scheduled mock between two participants.
-- -----------------------------------------------------------------------------
create table session (
  id                uuid primary key default gen_random_uuid(),
  request_id        uuid references request (id),
  participant_a_id  uuid not null references learner (id),
  participant_b_id  uuid not null references learner (id),
  scheduled_at      timestamptz,
  meet_link         text,
  gcal_event_id     text,
  status            text,
  did_it_happen_a   text,
  did_it_happen_b   text,
  cancelled_by      uuid references learner (id),
  cancelled_at      timestamptz
);


-- -----------------------------------------------------------------------------
-- feedback: one peer's feedback for a session (rubric + free text + AI polish).
-- -----------------------------------------------------------------------------
create table feedback (
  id             uuid primary key default gen_random_uuid(),
  session_id     uuid not null references session (id) on delete cascade,
  giver_id       uuid not null references learner (id),
  receiver_id    uuid not null references learner (id),
  rubric_scores  jsonb,
  raw_text       text,
  polished_text  text,
  flagged        boolean not null default false,
  submitted_at   timestamptz not null default now()
);


-- -----------------------------------------------------------------------------
-- scheduled_action: the work queue the 15-min cron scans (reminders, lapses,
-- prep emails, did-it-happen, feedback consolidation, etc.). related_id is a
-- polymorphic pointer (no FK) to whatever row the action concerns.
-- -----------------------------------------------------------------------------
create table scheduled_action (
  id           uuid primary key default gen_random_uuid(),
  action_type  text not null,
  related_id   uuid,
  due_at       timestamptz not null,
  status       text not null default 'pending',
  attempts     integer not null default 0,
  payload      jsonb
);


-- =============================================================================
-- Indexes (primary keys are already indexed; auth_user_id is indexed by its
-- UNIQUE constraint; profile/reliability learner_id are indexed as PKs).
-- Add foreign-key indexes plus the two lookups the brief leans on.
-- =============================================================================
create index idx_learner_email             on learner (email);
create index idx_learner_status            on learner (status);

create index idx_request_requester_id      on request (requester_id);

create index idx_slot_request_id           on slot (request_id);

create index idx_invitation_request_id     on invitation (request_id);
create index idx_invitation_invitee_id     on invitation (invitee_id);

create index idx_session_request_id        on session (request_id);
create index idx_session_participant_a_id  on session (participant_a_id);
create index idx_session_participant_b_id  on session (participant_b_id);
create index idx_session_cancelled_by      on session (cancelled_by);

create index idx_feedback_session_id       on feedback (session_id);
create index idx_feedback_giver_id         on feedback (giver_id);
create index idx_feedback_receiver_id      on feedback (receiver_id);


-- =============================================================================
-- Row Level Security
-- =============================================================================

-- Enable RLS on every table.
alter table learner          enable row level security;
alter table profile          enable row level security;
alter table reliability      enable row level security;
alter table request          enable row level security;
alter table slot             enable row level security;
alter table invitation       enable row level security;
alter table session          enable row level security;
alter table feedback         enable row level security;
alter table scheduled_action enable row level security;

-- ---- learner: a signed-in user may read/update only their own row ----------
create policy "learner_select_own" on learner
  for select
  using (auth_user_id = auth.uid());

create policy "learner_update_own" on learner
  for update
  using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid());

-- ---- profile: read/update only the profile of your own learner row ---------
create policy "profile_select_own" on profile
  for select
  using (
    exists (
      select 1 from learner l
      where l.id = profile.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

create policy "profile_update_own" on profile
  for update
  using (
    exists (
      select 1 from learner l
      where l.id = profile.learner_id
        and l.auth_user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from learner l
      where l.id = profile.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

-- ---- reliability: read/update only your own learner's reliability ----------
create policy "reliability_select_own" on reliability
  for select
  using (
    exists (
      select 1 from learner l
      where l.id = reliability.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

create policy "reliability_update_own" on reliability
  for update
  using (
    exists (
      select 1 from learner l
      where l.id = reliability.learner_id
        and l.auth_user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from learner l
      where l.id = reliability.learner_id
        and l.auth_user_id = auth.uid()
    )
  );

-- request, slot, invitation, session, feedback, scheduled_action:
-- RLS enabled, NO policies => no client (anon/authenticated) access at all.
-- The server's service-role key bypasses RLS; feature-specific policies will be
-- added in the phase that builds each feature.
