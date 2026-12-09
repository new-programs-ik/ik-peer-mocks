-- =============================================================================
-- 0027_feedback_scorecard.sql
-- Feedback scorecard: per-skill ratings (chosen from the session's interview
-- types, see lib/feedback-rubric.ts) and a "would you hire them for this
-- round?" signal. Both are additive and nullable, so feedback left before this
-- change is unaffected. Written by the submitFeedback server action via the
-- service-role client right after submit_feedback saves the row (same pattern
-- as the polish update); readable by reviewer + recipient through the existing
-- feedback_select_party policy. No function or policy changes.
-- =============================================================================

alter table feedback add column if not exists skill_ratings jsonb;
alter table feedback add column if not exists hire_signal text;

do $$
begin
  alter table feedback
    add constraint feedback_hire_signal_check
    check (hire_signal is null or hire_signal in ('strong_no', 'no', 'yes', 'strong_yes'));
exception when duplicate_object then null;
end $$;
