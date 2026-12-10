-- 0030: learners may only edit their own PROFILE fields directly.
-- Before this, the authenticated role could UPDATE every column of its own
-- learner row (RLS learner_update_own) — incl. is_admin, suspended,
-- pilot_partner, consent/participation, email and deleted_at, i.e. promote
-- itself to admin — and its own reliability score. All other writes go through
-- SECURITY DEFINER functions or the service-role client, which these column
-- grants don't affect. New columns are NOT editable unless added here.

revoke update on public.learner from authenticated, anon;
grant update (
  full_name, country, timezone, linkedin_url, primary_language, language_skill,
  total_experience_years, primary_domain, primary_domain_years, secondary_domain,
  role_domain, wants_switch, target_domain, recent_company, recent_title,
  recent_level, target_companies, tech_stack, education, status
) on public.learner to authenticated;

-- Reliability and the unused legacy profile table: no direct learner edits.
revoke update on public.reliability from authenticated, anon;
revoke update on public.profile from authenticated, anon;

-- Requests: the edit form updates only these detail columns directly
-- (app/request/[id]/edit/edit-form.tsx); status / expiry / capacity /
-- closed_by_owner change only through functions.
revoke update on public.request from authenticated, anon;
grant update (topic, description, role_domain, target_company, level, interview_types)
  on public.request to authenticated;
