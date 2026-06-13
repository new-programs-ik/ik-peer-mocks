-- =============================================================================
-- IK Peer Mocks — Claim-on-sign-in policy (migration 0003)
--
-- Learner rows are pre-seeded as 'unclaimed' (auth_user_id IS NULL). When a
-- person signs in with Google, we link their account to the learner row whose
-- email matches their authenticated email — "claiming" the row.
--
-- This adds ONE permissive UPDATE policy on learner that allows exactly that.
-- It does NOT replace the existing own-row policies; permissive policies are
-- OR'd together, so this only *widens* what a signed-in user may update, and
-- only in a tightly constrained way.
--
-- Why it's safe:
--   USING  ( auth_user_id IS NULL AND email = auth.jwt() ->> 'email' )
--     -> a user can target ONLY a row that is still unclaimed AND whose email
--        equals their own authenticated email. They cannot touch claimed rows
--        or rows belonging to a different email.
--   WITH CHECK ( auth_user_id = auth.uid() )
--     -> the only allowed result is setting auth_user_id to THEIR OWN id. They
--        cannot claim a row on behalf of someone else.
--   Once claimed, auth_user_id is no longer NULL, so this policy stops applying
--   to that row (later sign-ins match nothing) — claiming is idempotent.
-- =============================================================================

create policy "learner_claim_unclaimed" on learner
  for update
  using ( auth_user_id is null and email = auth.jwt() ->> 'email' )
  with check ( auth_user_id = auth.uid() );
