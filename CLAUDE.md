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
- **Phase 1 in progress.**
  - Database schema **applied** to stage (Section-14 model + RLS, migration
    `supabase/migrations/0001_core_schema.sql`).
  - Migration `0002_learner_email_unique.sql` adds `UNIQUE(email)` on learner
    (natural identifier for claim-on-sign-in + duplicate backstop).
  - Dummy data **imported** to stage via `scripts/import-learners.ts` (CLI;
    service-role key from env; header→column map; IANA timezone + domain-taxonomy
    transforms; idempotent upsert-by-email). Source: `scripts/seed-data/
    dummy_learners.csv` (~60 fake, diverse learners).
  - **Claim-on-sign-in** (migration `0003_claim_policy.sql` added an RLS UPDATE
    policy, kept in place). Being finalized via migration `0004_claim_function.sql`:
    a SECURITY DEFINER `claim_learner_row()` that resolves the caller's email from
    the JWT (top-level OR user_metadata — Google OAuth often nests it) and links
    the matching unclaimed learner row to auth.uid(). `/dashboard` calls it via
    `supabase.rpc(...)` under the user's session (NO service-role key in the app).
    Migration 0004 also adds a TEMPORARY `claim_debug_identity()` for the debug
    panel. `/dashboard` shows the claimed profile (or a friendly "no record"
    message) + TEMPORARY diagnostic + DEBUG panel — **remove debug bits + drop
    `claim_debug_identity()` before launch**; `/auth/callback` is plain exchange.
- Next in Phase 1: onboarding form (no resume), Onboarding + Quiz agents,
  consent + delete-my-data.