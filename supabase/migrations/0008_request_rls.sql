-- =============================================================================
-- IK Peer Mocks — Own-row RLS for request & slot (migration 0008)
--
-- NOTE ON NUMBERING: the request called this "migration 0007", but 0007 already
-- exists (0007_normalized_profile.sql). Numbered 0008 to keep ordering clean.
--
-- request and slot currently have RLS enabled with NO policies (fully locked).
-- This adds ONLY owner-scoped policies so a signed-in learner can create and see
-- THEIR OWN requests and slots. "The caller's own learner id" = the learner row
-- whose auth_user_id = auth.uid().
--
-- No "read other people's requests" policy yet — the Open Requests board and
-- matching are later steps and will add their own. Everything else stays locked.
-- =============================================================================

-- Helper expression used throughout: the caller's own learner id.
--   (select id from public.learner where auth_user_id = (select auth.uid()))
-- The nested (select auth.uid()) is the Supabase-recommended form for performance.

-- ---- request: insert / select / update, all scoped to the owner -------------
create policy "request_insert_own" on request
  for insert
  with check (
    requester_id = (select id from public.learner where auth_user_id = (select auth.uid()))
  );

create policy "request_select_own" on request
  for select
  using (
    requester_id = (select id from public.learner where auth_user_id = (select auth.uid()))
  );

create policy "request_update_own" on request
  for update
  using (
    requester_id = (select id from public.learner where auth_user_id = (select auth.uid()))
  )
  with check (
    requester_id = (select id from public.learner where auth_user_id = (select auth.uid()))
  );

-- ---- slot: insert / select, scoped to slots of the caller's own requests ----
create policy "slot_insert_own" on slot
  for insert
  with check (
    exists (
      select 1 from public.request r
      where r.id = slot.request_id
        and r.requester_id = (select id from public.learner where auth_user_id = (select auth.uid()))
    )
  );

create policy "slot_select_own" on slot
  for select
  using (
    exists (
      select 1 from public.request r
      where r.id = slot.request_id
        and r.requester_id = (select id from public.learner where auth_user_id = (select auth.uid()))
    )
  );
