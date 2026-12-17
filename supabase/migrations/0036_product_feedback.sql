-- 0036_product_feedback.sql
--
-- "Send feedback": members tell the IK team what to improve in the app, or
-- what they like. Not a scorecard: that is public.feedback, about a partner.
-- Design note: docs/superpowers/specs/2026-12-17-send-feedback-design.md
--
-- Nobody reaches this table through the API, signed in or not: row-level
-- security is on with no policies, and the signed-out and signed-in roles hold
-- no privileges on it. The app's server writes and reads it with the service
-- role, after checking who is signed in (app/feedback/actions.ts, which also
-- keeps to 10 messages a person a day) or that the caller is an admin
-- (/admin/feedback).
--
-- Leaving: "erase everything" (by the person or by an admin) deletes their
-- rows (lib/product-feedback-store.ts eraseFeedbackOf). "Anonymize" keeps
-- them, under the scrubbed "Former member" learner row.

create table if not exists public.product_feedback (
  id          uuid primary key default gen_random_uuid(),
  learner_id  uuid not null references public.learner(id) on delete cascade,
  rating      smallint not null check (rating between 1 and 5),
  -- What it is about: one or more of these (a message can be about several things).
  kinds       text[] not null check (
                cardinality(kinds) between 1 and 3
                and kinds <@ array['idea', 'problem', 'praise']::text[]),
  message     text not null check (char_length(btrim(message)) >= 1 and char_length(message) <= 2000),
  page        text check (page is null or char_length(page) <= 200),
  contact_ok  boolean not null default false,
  created_at  timestamptz not null default now()
);

comment on table public.product_feedback is
  'Send feedback: a member''s rating (1-5), what it is about (one or more types) and message about the app. Service role only.';
comment on column public.product_feedback.page is
  'The path the member was on when they opened the form (no query string).';
comment on column public.product_feedback.contact_ok is
  'They ticked "It''s OK to contact me about this".';

create index if not exists product_feedback_created_idx
  on public.product_feedback (created_at desc);
create index if not exists product_feedback_learner_idx
  on public.product_feedback (learner_id, created_at desc);

alter table public.product_feedback enable row level security;
revoke all on table public.product_feedback from public, anon, authenticated;
grant all on table public.product_feedback to service_role;
