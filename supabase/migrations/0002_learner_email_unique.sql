-- =============================================================================
-- IK Peer Mocks — Make learner.email unique (migration 0002)
--
-- Email is the natural identifier for a learner: the upcoming claim-on-sign-in
-- step matches a signed-in account to its learner row by email, and the CSV
-- importer treats email as the upsert key. This UNIQUE constraint makes that
-- guarantee at the database level and backstops against duplicate-email rows.
--
-- Note: this will fail if the learner table already contains duplicate emails.
-- The importer lowercases and de-duplicates emails, so a clean import won't.
-- =============================================================================

alter table learner
  add constraint learner_email_key unique (email);
