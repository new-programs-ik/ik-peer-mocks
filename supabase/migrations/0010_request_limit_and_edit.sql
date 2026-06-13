-- =============================================================================
-- IK Peer Mocks — Request session limit + edit/delete guards (migration 0010)
--
-- NOTE ON NUMBERING: the request called this "migration 0009", but 0009 already
-- exists (0009_request_description.sql). Numbered 0010 to keep ordering clean.
--
-- 1) request.max_sessions (1-3, default 1): how many separate mock sessions the
--    requester is open to from this request. Enforcement happens at booking time
--    (later); for now we just store it.
-- 2) request DELETE (own): a requester can delete their own request. (Child slots
--    are removed automatically by the existing ON DELETE CASCADE from slot ->
--    request.)
-- 3) slot UPDATE / DELETE (own): a requester may change or remove only their own
--    slots that are still 'open' AND start more than 24 hours from now — so
--    booked or imminent slots can't be edited/removed. Same-row conditions, so
--    they live in the policy itself.
--
-- The existing request INSERT/SELECT/UPDATE and slot INSERT/SELECT own-policies
-- are unchanged.
-- =============================================================================

-- 1) Session limit -----------------------------------------------------------
alter table request
  add column max_sessions integer not null default 1
    constraint request_max_sessions_chk check (max_sessions between 1 and 3);

-- 2) request DELETE (own) ----------------------------------------------------
create policy "request_delete_own" on request
  for delete
  using (
    requester_id = (select id from public.learner where auth_user_id = (select auth.uid()))
  );

-- 3) slot UPDATE (own, open, >24h away) --------------------------------------
create policy "slot_update_own" on slot
  for update
  using (
    slot.status = 'open'
    and slot.start_time > now() + interval '24 hours'
    and exists (
      select 1 from public.request r
      where r.id = slot.request_id
        and r.requester_id = (select id from public.learner where auth_user_id = (select auth.uid()))
    )
  )
  with check (
    slot.status = 'open'
    and slot.start_time > now() + interval '24 hours'
    and exists (
      select 1 from public.request r
      where r.id = slot.request_id
        and r.requester_id = (select id from public.learner where auth_user_id = (select auth.uid()))
    )
  );

-- 3) slot DELETE (own, open, >24h away) --------------------------------------
create policy "slot_delete_own" on slot
  for delete
  using (
    slot.status = 'open'
    and slot.start_time > now() + interval '24 hours'
    and exists (
      select 1 from public.request r
      where r.id = slot.request_id
        and r.requester_id = (select id from public.learner where auth_user_id = (select auth.uid()))
    )
  );
