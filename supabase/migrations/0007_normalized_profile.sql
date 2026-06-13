-- =============================================================================
-- IK Peer Mocks — Normalized profile storage (migration 0007)
--
-- NOTE ON NUMBERING: the request called this "migration 0006", but 0006 already
-- exists (0006_self_register.sql). Numbered 0007 to keep ordering unambiguous.
--
-- Adds two nullable columns to learner for the Onboarding/Profile AI agent's
-- output:
--   normalized_profile — the full tagged result (source ai|fallback, model,
--                         prompt version, token usage, and the structured output)
--   normalized_at      — when it was last normalized
--
-- No RLS change needed: the existing learner policies cover reads/updates by the
-- owner, and the agent script writes with the service-role key (bypasses RLS).
-- =============================================================================

alter table learner
  add column normalized_profile jsonb,
  add column normalized_at      timestamptz;
