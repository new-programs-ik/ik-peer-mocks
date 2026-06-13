-- =============================================================================
-- IK Peer Mocks — Drop the temporary claim debug helper (migration 0005)
--
-- claim_debug_identity() was a temporary instrumentation function (added in
-- migration 0004) used only to display the caller's token values while we
-- debugged claim-on-sign-in. The bug is fixed and verified, so we remove it.
--
-- This does NOT touch claim_learner_row() — that function is the permanent
-- claim mechanism and stays in place.
-- =============================================================================

drop function if exists public.claim_debug_identity();
