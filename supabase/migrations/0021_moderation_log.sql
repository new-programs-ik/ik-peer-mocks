-- =============================================================================
-- IK Peer Mocks — Moderation agent (Agent 4): audit log (migration 0021)
--
-- NOTE ON NUMBERING: "next number" — 0020 already exists, so this is 0021.
--
-- Adds moderation_log: one row per content-safety check of user free-text that
-- another person would see (request descriptions, feedback, cancel/outcome
-- notes). result is 'clean' (allowed), 'flagged' (blocked), or 'failed_open'
-- (the AI call errored, so we ALLOWED the text through but recorded it for
-- review). This is admin/diagnostic data: RLS is ON with NO select policy, so no
-- end user can read it; writes happen via the service-role admin client (which
-- bypasses RLS). Read it via the Supabase SQL editor / service role.
-- =============================================================================

create table moderation_log (
  id                 uuid primary key default gen_random_uuid(),
  surface            text not null,
  related_id         uuid,
  author_learner_id  uuid references learner (id),
  input_excerpt      text,
  result             text not null check (result in ('clean', 'flagged', 'failed_open')),
  categories         jsonb,
  model              text,
  prompt_version     text,
  created_at         timestamptz not null default now()
);

create index idx_moderation_log_created_at on moderation_log (created_at);
create index idx_moderation_log_result     on moderation_log (result);

-- RLS on, no policies => no anon/authenticated access at all. The server's
-- service-role key bypasses RLS for inserts and for operator reads.
alter table moderation_log enable row level security;
