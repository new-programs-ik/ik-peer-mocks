-- =============================================================================
-- IK Peer Mocks — Add request.description (migration 0009)
--
-- NOTE ON NUMBERING: the request called this "migration 0008", but 0008 already
-- exists (0008_request_rls.sql). Numbered 0009 to keep ordering unambiguous.
--
-- Adds a nullable free-text "description" to request — the requester's practice
-- context (topics, target role/company, areas to focus on). No RLS change: the
-- existing request own-row policies already cover this column. (Moderation will
-- scan this field in a later phase.)
-- =============================================================================

alter table request
  add column description text;
