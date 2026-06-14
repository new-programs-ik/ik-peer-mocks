-- =============================================================================
-- IK Peer Mocks — Suggestions cache (migration 0015)
--
-- NOTE ON NUMBERING: "next number" — 0014 already exists, so this is 0015.
--
-- Caches a request's ranked match suggestions so opening "View suggestions"
-- doesn't recompute (and re-call the AI) every time. Served when < 24h old;
-- otherwise recomputed and replaced. Invalidated (row deleted) by the server on
-- any request edit (4c paths) and auto-removed if the request is deleted.
--
-- RLS: only the request's owner may READ its cache row. Writes happen
-- server-side with the service-role key (bypasses RLS), so no write policy.
-- =============================================================================

create table request_suggestions_cache (
  request_id     uuid primary key references request (id) on delete cascade,
  results        jsonb not null, -- { source, matches: [...] } — the full ranked list
  model          text,
  prompt_version text,
  computed_at    timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

alter table request_suggestions_cache enable row level security;

create policy "rsc_select_own" on request_suggestions_cache
  for select
  using (
    exists (
      select 1 from public.request r
      where r.id = request_suggestions_cache.request_id
        and r.requester_id = (select id from public.learner where auth_user_id = (select auth.uid()))
    )
  );
