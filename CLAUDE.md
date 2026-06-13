# IK Peer Mocks — how to work with me (Claude Code)

**Read `docs/IK_Peer_Mocks_Build_Brief.md` first — it is the single source of truth**
for the product design, the five AI agents, the data model, and all constraints.
This file is the *how we work together* layer on top of it.

## Who I'm working with
- The person driving this build is a **product manager, not a software engineer.**
- After every step, explain in plain language **what you did, why, and exactly what
  to verify.** Avoid jargon; when a technical term is unavoidable, define it briefly.

## How to work
- **Small, reviewable steps.** Do only what the current step asks; never build ahead.
- **Reliability and fewer moving parts over cleverness.** Keep things standard and
  minimal — no extra libraries, folders, abstractions, or "nice-to-haves" a step
  doesn't need.
- **When anything is ambiguous, ask before assuming.** Flag risks; be honest about
  trade-offs.

## Hard guardrails (never violate)
- **Never use AI for an operation that needs a hard guarantee** (auth, email,
  calendar, slot locking, reminders, scoring). AI is for judgment only.
- **Sensitive fields are forbidden:** salary, US work authorization, gender, race,
  veteran status. Never import, store, pass to any agent, or show to peers.
- **Data:** build and test against stage / dummy data only — never real learner data.
- **Validate every AI output** against its schema; reject + retry; fall back to a
  deterministic default if retries fail. Never trust unvalidated AI output.
- **Secrets:** server-only keys stay server-side; never commit `.env*` files; keep
  Row Level Security on by default (each learner sees only their own data).
- **Time:** store everything in UTC; convert only at display.

## Current state
- **Phase 0 complete.** Scaffold + landing page deployed and live on Vercel; Google
  sign-in + a protected dashboard are working (Supabase Auth via `@supabase/ssr`,
  session refresh in `proxy.ts` — Next 16's renamed middleware).
- **Phase 1 started.** Database foundation landed: full core schema + Row Level
  Security in `supabase/migrations/0001_core_schema.sql` (run via the Supabase SQL
  Editor — not yet applied by code). No import logic or UI yet.
- Next in Phase 1: onboarding form (no resume), one-time CSV import of the existing
  onboarding export (Section 6 mapping, excluding bucket B), claim-on-sign-in by
  email, Onboarding + Quiz agents, consent + delete-my-data.