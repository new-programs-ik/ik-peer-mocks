# Peer Cohorts + Invite Links Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let IK run invite-based pilots in cohorts — admins create a cohort with a join link, members invite classmates, and suggestions/Browse favour your own cohort (within the request's role) — after first closing a hole that lets learners edit protected fields on their own row.

**Architecture:** Two migrations: `0030` restricts what the `authenticated` role may UPDATE (column grants); `0031` adds `peer_cohort` (+ learner columns, an invite log and a SECURITY DEFINER `join_cohort`). Pure helpers (`lib/cohorts.ts`, `lib/matching/cohort-order.ts`) hold all rules and are checked with node scripts. Join flow = `/join/[code]` page + a cookie hand-off through sign-in to a `/join/complete` route. Matching attaches a rank group to each candidate and sorts by it before score; the UI sorts the same way.

**Tech Stack:** Next.js 16 (App Router, server actions, `after()`), Supabase Postgres + RLS (SECURITY DEFINER functions), `@supabase/ssr`, Tailwind v4 tokens, Gmail API sender (`lib/email`).

Spec: `docs/superpowers/specs/2026-12-11-cohorts-and-invites-design.md`.

## Global Constraints

- The person driving this is a PM: after each task, explain in plain language what changed and what to verify (CLAUDE.md).
- Commit ONLY when the user asks. Identity: `git -c user.name="New Programs IK" -c user.email="new-programs@interviewkickstart.com" commit`; end messages with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. The user pushes (`git -C C:\Users\Admin\Downloads\ik-peer-mocks push origin main`).
- Production DB = Supabase project `qrqprnwupggqlwzdiwla`. Apply each migration with the Supabase connector (`apply_migration`) BEFORE pushing app code that needs it; migrations must be additive/backward-compatible with the live app.
- Live tests use only the two test accounts (Adil = admin, built-in browser pane; b2c = Chrome). Never email or invite real learners; never paste learner names/emails into chat.
- Naming: new table `peer_cohort` (the legacy `learner.cohort` text column from the import is unrelated — leave it alone).
- Join code: 8 characters from `ABCDEFGHJKLMNPQRSTUVWXYZ23456789`.
- Emailed invites: at most 10 per member per rolling 24 hours; fixed text only.
- Admin pages format dates with `adminTime` (`lib/admin/format.ts`).
- Type check: `npx tsc --noEmit -p .` · Lint: `npx eslint <paths>` · Build: `NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=placeholder npx next build` (run `rm -rf .next/types` first if a stale type error appears).
- Rule checks are node scripts in `scripts/checks/*.mts` using `node:assert/strict`, run with `node scripts/checks/<file>.mts` (Node 24 strips TS types).

## File map

| File | Responsibility |
|---|---|
| `supabase/migrations/0030_lock_down_self_updates.sql` (new) | Column-level UPDATE grants for learners (security fix) |
| `supabase/migrations/0031_peer_cohorts.sql` (new) | `peer_cohort`, learner cohort columns, `peer_cohort_invite`, `join_cohort()` |
| `lib/cohorts.ts` (new) | Pure: join codes, join URLs, join-intent cookie value, email parsing, limits |
| `lib/matching/cohort-order.ts` (new) | Pure: cohort group, rank group, suggestion comparator |
| `lib/peer-cohort.ts` (new) | Server: the viewer's cohort; Browse cohort-first sort |
| `lib/admin/cohorts.ts` (new) | Admin reads: cohort list/detail/options |
| `scripts/checks/cohorts.check.mts`, `scripts/checks/cohort-order.check.mts` (new) | Rule checks |
| `app/join/[code]/page.tsx`, `app/join/join-intent.tsx`, `app/join/join-cohort-button.tsx`, `app/join/actions.ts`, `app/join/complete/route.ts`, `app/join/invite-classmates.tsx` (new) | Join + invite UI/actions |
| `app/admin/cohort-actions.ts`, `app/admin/cohorts/page.tsx`, `app/admin/cohorts/create-cohort-form.tsx`, `app/admin/cohorts/[id]/page.tsx`, `app/admin/cohorts/[id]/cohort-link-controls.tsx`, `app/admin/learners/[id]/learner-cohort-select.tsx` (new) | Admin cohort management |
| Modified: `lib/matching/{index,types}.ts`, `app/matches/{types.ts,match-card.tsx}`, `app/requests/suggestions-panel.tsx`, `app/home/page.tsx`, `app/settings/page.tsx`, `app/browse/page.tsx`, `components/nav/nav-config.tsx`, `lib/email/templates.ts`, `lib/admin/{audit,data}.ts`, `app/admin/admin-nav.tsx`, `app/admin/learners/page.tsx`, `app/admin/learners/[id]/page.tsx`, `app/help/page.tsx`, `CLAUDE.md` | Wiring |

---

### Task 1: Lock down learner self-edits (security fix — do first)

Today the `authenticated` role can UPDATE every column of its own `learner` row (RLS `learner_update_own`), including `is_admin`, `suspended`, `pilot_partner`, consent/participation, `email` and `deleted_at`; and its own `reliability` row (score). The only direct learner write the app makes is the profile form (`app/onboarding/actions.ts` `saveProfile`); the only direct request write is the edit form's detail update (`app/request/[id]/edit/edit-form.tsx`). Everything else uses SECURITY DEFINER functions or the service-role client, which column grants don't affect.

**Files:**
- Create: `supabase/migrations/0030_lock_down_self_updates.sql`

**Interfaces:**
- Produces: `authenticated` may UPDATE only these learner columns: `full_name, country, timezone, linkedin_url, primary_language, language_skill, total_experience_years, primary_domain, primary_domain_years, secondary_domain, role_domain, wants_switch, target_domain, recent_company, recent_title, recent_level, target_companies, tech_stack, education, status`; only these request columns: `topic, description, role_domain, target_company, level, interview_types`; nothing on `reliability` / `profile`.

- [ ] **Step 1: Run the failing check (production, read-only effect)**

Run with the Supabase connector `execute_sql` on `qrqprnwupggqlwzdiwla`:

```sql
do $$
begin
  set local role authenticated;
  update public.learner set is_admin = true where false;   -- privilege is checked even if no row matches
  raise exception 'STILL_ALLOWED';
exception
  when insufficient_privilege then raise notice 'BLOCKED';
end $$;
```

Expected now: ERROR `STILL_ALLOWED` (the hole exists).

- [ ] **Step 2: Write the migration**

`supabase/migrations/0030_lock_down_self_updates.sql`:

```sql
-- 0030: learners may only edit their own PROFILE fields directly.
-- Before this, the authenticated role could UPDATE every column of its own
-- learner row (RLS learner_update_own) — incl. is_admin, suspended,
-- pilot_partner, consent/participation, email and deleted_at, i.e. promote
-- itself to admin — and its own reliability score. All other writes go through
-- SECURITY DEFINER functions or the service-role client, which these column
-- grants don't affect. New columns are NOT editable unless added here.

revoke update on public.learner from authenticated, anon;
grant update (
  full_name, country, timezone, linkedin_url, primary_language, language_skill,
  total_experience_years, primary_domain, primary_domain_years, secondary_domain,
  role_domain, wants_switch, target_domain, recent_company, recent_title,
  recent_level, target_companies, tech_stack, education, status
) on public.learner to authenticated;

-- Reliability and the unused legacy profile table: no direct learner edits.
revoke update on public.reliability from authenticated, anon;
revoke update on public.profile from authenticated, anon;

-- Requests: the edit form updates only these detail columns directly
-- (app/request/[id]/edit/edit-form.tsx); status / expiry / capacity /
-- closed_by_owner change only through functions.
revoke update on public.request from authenticated, anon;
grant update (topic, description, role_domain, target_company, level, interview_types)
  on public.request to authenticated;
```

- [ ] **Step 3: Apply it**

Supabase connector `apply_migration`, project `qrqprnwupggqlwzdiwla`, name `0030_lock_down_self_updates`, query = the file body.

- [ ] **Step 4: Re-run the check from Step 1**

Expected: completes without error (notice `BLOCKED`). Also run:

```sql
select json_agg(column_name order by column_name) as learner_updatable
from information_schema.column_privileges
where table_schema='public' and table_name='learner' and grantee='authenticated' and privilege_type='UPDATE';
```

Expected: exactly the 20 profile columns listed under Interfaces (no `is_admin`, `suspended`, `pilot_partner`, `email`, `deleted_at`).

- [ ] **Step 5: Live check that the profile form still saves**

In the built-in browser pane (Adil): Settings → Edit profile → Save without changes. Expected: back on Home / saved, no "Could not save" error. Then My Requests → Edit on any open request → change only the topic text → Save. Expected: "Your changes have been saved." (If there's no open request, skip this sub-check and say so.)

- [ ] **Step 6: Commit (when the user asks)**

```bash
git add supabase/migrations/0030_lock_down_self_updates.sql
git -c user.name="New Programs IK" -c user.email="new-programs@interviewkickstart.com" commit -m "Security: learners may only edit their own profile fields

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Peer cohort database + pure helpers

**Files:**
- Create: `supabase/migrations/0031_peer_cohorts.sql`
- Create: `lib/cohorts.ts`
- Test: `scripts/checks/cohorts.check.mts`

**Interfaces:**
- Produces (DB): table `peer_cohort(id, name, join_code, link_active, created_at, created_by_learner_id)`; learner columns `peer_cohort_id`, `peer_cohort_joined_at`, `invited_by_learner_id`; table `peer_cohort_invite(id, peer_cohort_id, inviter_learner_id, email, created_at)`; RPC `join_cohort(p_code text, p_by uuid, p_move boolean) returns jsonb` → `{ok:true, cohort_name}` or `{ok:false, reason: 'no_learner'|'not_allowed'|'inactive'|'already_member'|'needs_move', cohort_name?, current_name?}`.
- Produces (TS, `lib/cohorts.ts`): `JOIN_CODE_ALPHABET`, `JOIN_CODE_LENGTH`, `JOIN_INTENT_COOKIE = "join_intent"`, `JOIN_INTENT_MAX_AGE = 3600`, `INVITES_PER_DAY = 10`, `normalizeJoinCode(raw): string | null`, `isUuid(v): v is string`, `generateJoinCode(randomInt: (max: number) => number): string`, `buildJoinUrl(appUrl: string, code: string, by?: string | null): string`, `encodeJoinIntent(code: string, by?: string | null): string`, `parseJoinIntent(value?: string | null): { code: string; by: string | null } | null`, `parseInviteEmails(text: string): { valid: string[]; invalid: string[] }`, `appUrl(): string`.

- [ ] **Step 1: Write the failing check**

`scripts/checks/cohorts.check.mts`:

```ts
import assert from "node:assert/strict";

const m = await import(new URL("../../lib/cohorts.ts", import.meta.url).href);
const by = "799e14a8-0ab7-4b74-b118-02988805970a";

assert.equal(m.normalizeJoinCode(" k7qm3xpa "), "K7QM3XPA");
assert.equal(m.normalizeJoinCode("K7QM3XP"), null); // too short
assert.equal(m.normalizeJoinCode("K7QM3XP0"), null); // 0 not in alphabet
assert.equal(m.normalizeJoinCode("COMPLETE"), null); // contains O → can't clash with /join/complete

let i = 0;
assert.equal(m.generateJoinCode(() => i++ % 32), "ABCDEFGH");
assert.ok(m.normalizeJoinCode(m.generateJoinCode((max: number) => Math.floor(Math.random() * max))));

assert.equal(m.buildJoinUrl("https://x.app/", "ABCDEFGH", by), `https://x.app/join/ABCDEFGH?by=${by}`);
assert.equal(m.buildJoinUrl("https://x.app", "ABCDEFGH", "nope"), "https://x.app/join/ABCDEFGH");

assert.deepEqual(m.parseJoinIntent(encodeURIComponent(m.encodeJoinIntent("ABCDEFGH", by))), { code: "ABCDEFGH", by });
assert.deepEqual(m.parseJoinIntent("abcdefgh"), { code: "ABCDEFGH", by: null });
assert.equal(m.parseJoinIntent("bad"), null);
assert.equal(m.parseJoinIntent(undefined), null);

assert.deepEqual(m.parseInviteEmails("A@x.com, b@y.org\nnot-an-email; a@x.com"), {
  valid: ["a@x.com", "b@y.org"],
  invalid: ["not-an-email"],
});

console.log("cohorts checks passed");
```

- [ ] **Step 2: Run it to see it fail**

Run: `node scripts/checks/cohorts.check.mts`
Expected: FAIL — `Cannot find module …/lib/cohorts.ts`.

- [ ] **Step 3: Write `lib/cohorts.ts`**

```ts
// Pure helpers for peer cohorts (spec 2026-12-11, migration 0031). No server-only
// imports, so node checks, server code and client components can all use it.

export const JOIN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
export const JOIN_CODE_LENGTH = 8;
export const JOIN_INTENT_COOKIE = "join_intent";
export const JOIN_INTENT_MAX_AGE = 60 * 60; // 1 hour, in seconds
export const INVITES_PER_DAY = 10;

const CODE_RE = new RegExp(`^[${JOIN_CODE_ALPHABET}]{${JOIN_CODE_LENGTH}}$`);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeJoinCode(raw: string | null | undefined): string | null {
  const c = String(raw ?? "").trim().toUpperCase();
  return CODE_RE.test(c) ? c : null;
}

export function isUuid(v: string | null | undefined): v is string {
  return UUID_RE.test(String(v ?? ""));
}

// randomInt(max) must return an integer in [0, max). Server code passes
// node:crypto's randomInt; checks pass a stub.
export function generateJoinCode(randomInt: (max: number) => number): string {
  let out = "";
  for (let i = 0; i < JOIN_CODE_LENGTH; i++) out += JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)];
  return out;
}

export function buildJoinUrl(appUrl: string, code: string, by?: string | null): string {
  const base = `${appUrl.replace(/\/+$/, "")}/join/${code}`;
  return by && isUuid(by) ? `${base}?by=${by}` : base;
}

// Cookie value carrying a join link through sign-in: "CODE" or "CODE.<uuid>".
export function encodeJoinIntent(code: string, by?: string | null): string {
  return by && isUuid(by) ? `${code}.${by}` : code;
}

export function parseJoinIntent(value: string | null | undefined): { code: string; by: string | null } | null {
  if (!value) return null;
  const [rawCode, rawBy] = decodeURIComponent(value).split(".");
  const code = normalizeJoinCode(rawCode);
  if (!code) return null;
  return { code, by: isUuid(rawBy) ? rawBy.toLowerCase() : null };
}

// Split a free-form list (commas, semicolons, spaces, new lines), lowercase,
// de-duplicate, and separate valid from invalid addresses.
export function parseInviteEmails(text: string): { valid: string[]; invalid: string[] } {
  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const part of String(text ?? "").split(/[\s,;]+/)) {
    const e = part.trim().toLowerCase();
    if (!e || seen.has(e)) continue;
    seen.add(e);
    (EMAIL_RE.test(e) ? valid : invalid).push(e);
  }
  return { valid, invalid };
}

// Server-side base URL for links in emails and admin pages.
export function appUrl(): string {
  return process.env.APP_URL || "https://ik-peer-mocks.vercel.app";
}
```

- [ ] **Step 4: Run the check**

Run: `node scripts/checks/cohorts.check.mts`
Expected: `cohorts checks passed`.

- [ ] **Step 5: Write the migration**

`supabase/migrations/0031_peer_cohorts.sql`:

```sql
-- 0031: Peer cohorts + invite links (spec 2026-12-11).
-- Admins create a cohort with a join code; joining sets learner.peer_cohort_id.
-- Members can email invites (logged in peer_cohort_invite for the daily limit).
-- Not editable by learners directly (0030's column grants don't include the new
-- columns); joining goes through join_cohort(). The legacy learner.cohort text
-- column from the onboarding import is unrelated.

create table if not exists public.peer_cohort (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  join_code text not null unique,
  link_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by_learner_id uuid references public.learner(id) on delete set null
);

alter table public.learner
  add column if not exists peer_cohort_id uuid references public.peer_cohort(id) on delete set null,
  add column if not exists peer_cohort_joined_at timestamptz,
  add column if not exists invited_by_learner_id uuid references public.learner(id) on delete set null;

create index if not exists learner_peer_cohort_idx
  on public.learner (peer_cohort_id) where peer_cohort_id is not null;

alter table public.peer_cohort enable row level security;
drop policy if exists peer_cohort_select_member on public.peer_cohort;
create policy peer_cohort_select_member on public.peer_cohort
  for select
  using (id = (select peer_cohort_id from public.learner where auth_user_id = auth.uid()));

create table if not exists public.peer_cohort_invite (
  id uuid primary key default gen_random_uuid(),
  peer_cohort_id uuid not null references public.peer_cohort(id) on delete cascade,
  inviter_learner_id uuid not null references public.learner(id) on delete cascade,
  email text not null,
  created_at timestamptz not null default now()
);
create index if not exists peer_cohort_invite_inviter_idx
  on public.peer_cohort_invite (inviter_learner_id, created_at);
alter table public.peer_cohort_invite enable row level security; -- no policies: service role only

create or replace function public.join_cohort(p_code text, p_by uuid, p_move boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me     learner%rowtype;
  v_cohort peer_cohort%rowtype;
  v_current_name text;
  v_by uuid;
begin
  select * into v_me from learner where auth_user_id = auth.uid();
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'no_learner');
  end if;
  if v_me.deleted_at is not null or coalesce(v_me.suspended, false) then
    return jsonb_build_object('ok', false, 'reason', 'not_allowed');
  end if;

  select * into v_cohort from peer_cohort where join_code = upper(trim(p_code));
  if not found or not v_cohort.link_active then
    return jsonb_build_object('ok', false, 'reason', 'inactive');
  end if;

  if v_me.peer_cohort_id = v_cohort.id then
    return jsonb_build_object('ok', false, 'reason', 'already_member', 'cohort_name', v_cohort.name);
  end if;
  if v_me.peer_cohort_id is not null and not coalesce(p_move, false) then
    select name into v_current_name from peer_cohort where id = v_me.peer_cohort_id;
    return jsonb_build_object('ok', false, 'reason', 'needs_move',
                              'current_name', v_current_name, 'cohort_name', v_cohort.name);
  end if;

  -- Only a member of the SAME cohort (not the joiner) counts as the inviter.
  if p_by is not null and p_by <> v_me.id
     and exists (select 1 from learner where id = p_by and peer_cohort_id = v_cohort.id) then
    v_by := p_by;
  end if;

  update learner
     set peer_cohort_id = v_cohort.id,
         peer_cohort_joined_at = now(),
         invited_by_learner_id = v_by
   where id = v_me.id;

  return jsonb_build_object('ok', true, 'cohort_name', v_cohort.name);
end;
$$;

grant execute on function public.join_cohort(text, uuid, boolean) to authenticated;
```

- [ ] **Step 6: Apply and verify the migration**

Supabase `apply_migration` (project `qrqprnwupggqlwzdiwla`, name `0031_peer_cohorts`). Then `execute_sql`:

```sql
select
  (select count(*) from information_schema.columns where table_schema='public' and table_name='learner'
     and column_name in ('peer_cohort_id','peer_cohort_joined_at','invited_by_learner_id')) as learner_cols,
  (select relrowsecurity from pg_class where oid='public.peer_cohort'::regclass) as cohort_rls,
  (select relrowsecurity from pg_class where oid='public.peer_cohort_invite'::regclass) as invite_rls,
  (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname='join_cohort') as join_fn;
```

Expected: `learner_cols=3, cohort_rls=true, invite_rls=true, join_fn=1`.

- [ ] **Step 7: Commit (when the user asks)** — `git add supabase/migrations/0031_peer_cohorts.sql lib/cohorts.ts scripts/checks/cohorts.check.mts` + commit "Peer cohorts: database + join-link helpers".

---

### Task 3: Suggestion order (role → own cohort → other members → imported list)

**Files:**
- Create: `lib/matching/cohort-order.ts`
- Modify: `lib/matching/types.ts`, `lib/matching/index.ts`, `app/matches/types.ts`, `app/matches/match-card.tsx`, `app/requests/suggestions-panel.tsx`
- Test: `scripts/checks/cohort-order.check.mts`

**Interfaces:**
- Consumes: learner column `peer_cohort_id` (Task 2).
- Produces: `cohortGroup(requesterCohortId, candidate): 0|1|2`, `rankGroup(roleMatch: boolean, group: 0|1|2): number`, `compareSuggestions(a, b)` for `{ pilotPartner?: boolean; rankGroup?: number; finalScore: number }`; `EnrichedMatch` gains `rankGroup: number; sameCohort: boolean; joined: boolean`; `UiMatch` gains optional `rankGroup?`, `sameCohort?`, `joined?`.

- [ ] **Step 1: Write the failing check**

`scripts/checks/cohort-order.check.mts`:

```ts
import assert from "node:assert/strict";

const o = await import(new URL("../../lib/matching/cohort-order.ts", import.meta.url).href);

assert.equal(o.cohortGroup("c1", { peer_cohort_id: "c1", auth_user_id: "u" }), 0);
assert.equal(o.cohortGroup("c1", { peer_cohort_id: "c2", auth_user_id: "u" }), 1);
assert.equal(o.cohortGroup("c1", { peer_cohort_id: null, auth_user_id: "u" }), 1);
assert.equal(o.cohortGroup("c1", { peer_cohort_id: null, auth_user_id: null }), 2);
assert.equal(o.cohortGroup(null, { peer_cohort_id: null, auth_user_id: "u" }), 1);
assert.equal(o.cohortGroup(null, { peer_cohort_id: null, auth_user_id: null }), 2);

assert.equal(o.rankGroup(true, 0), 0);
assert.equal(o.rankGroup(true, 2), 2);
assert.equal(o.rankGroup(false, 0), 3);
assert.equal(o.rankGroup(false, 2), 5);

const list = [
  { id: "imported-role", pilotPartner: false, rankGroup: 2, finalScore: 99 },
  { id: "cohort-other-role", pilotPartner: false, rankGroup: 3, finalScore: 95 },
  { id: "cohort-role", pilotPartner: false, rankGroup: 0, finalScore: 60 },
  { id: "pilot", pilotPartner: true, rankGroup: 1, finalScore: 50 },
  { id: "joined-role", pilotPartner: false, rankGroup: 1, finalScore: 70 },
  { id: "old-cache", finalScore: 80 }, // cached before cohorts: no rankGroup → treated as 0
];
assert.deepEqual(
  [...list].sort(o.compareSuggestions).map((x: { id: string }) => x.id),
  ["pilot", "old-cache", "cohort-role", "joined-role", "imported-role", "cohort-other-role"],
);

console.log("cohort-order checks passed");
```

- [ ] **Step 2: Run it to see it fail**

Run: `node scripts/checks/cohort-order.check.mts` — Expected: FAIL, module not found.

- [ ] **Step 3: Write `lib/matching/cohort-order.ts`**

```ts
// Suggestion order for peer cohorts (spec 2026-12-11). Pure — shared by the
// matching engine (server) and the suggestions panel (client).

// 0 = same cohort as the requester, 1 = has signed in (another cohort or none),
// 2 = never signed in (imported list).
export type CohortGroup = 0 | 1 | 2;

export function cohortGroup(
  requesterCohortId: string | null | undefined,
  candidate: { peer_cohort_id?: string | null; auth_user_id?: string | null },
): CohortGroup {
  if (requesterCohortId && candidate.peer_cohort_id === requesterCohortId) return 0;
  return candidate.auth_user_id ? 1 : 2;
}

// 0–2: people in the request's role, by cohort group; 3–5: everyone else, same order.
export function rankGroup(roleMatch: boolean, group: CohortGroup): number {
  return (roleMatch ? 0 : 3) + group;
}

type Sortable = { pilotPartner?: boolean; rankGroup?: number; finalScore: number };

// IK pilot partners first, then rank group, then score.
export function compareSuggestions(a: Sortable, b: Sortable): number {
  return (
    Number(b.pilotPartner === true) - Number(a.pilotPartner === true) ||
    (a.rankGroup ?? 0) - (b.rankGroup ?? 0) ||
    b.finalScore - a.finalScore
  );
}
```

- [ ] **Step 4: Run the check** — `node scripts/checks/cohort-order.check.mts` → `cohort-order checks passed`.

- [ ] **Step 5: Wire it into matching**

`lib/matching/types.ts` — in `type Learner`, directly above the line `  // Reliability (attached from the reliability table; null/"New" = no history).`, add:

```ts
  // Peer cohort (0031) + the ordering group findMatches attaches.
  peer_cohort_id?: string | null;
  cohort_group?: number;
  rank_group?: number;
```

`lib/matching/index.ts`:

1. Add the import after `import { isFlaggedPartner } from "../partner-quality.ts";`:
   ```ts
   import { cohortGroup, rankGroup, type CohortGroup } from "./cohort-order.ts";
   ```
2. In `LEARNER_COLUMNS` replace `"email, auth_user_id, pilot_partner";` with `"email, auth_user_id, pilot_partner, peer_cohort_id";`.
3. In `type EnrichedMatch`, after `  pilotPartner: boolean; // IK-picked pilot partner (shown first, with a badge)` add:
   ```ts
   rankGroup: number; // 0–5: role match first, then own cohort → members → imported
   sameCohort: boolean; // in the requester's peer cohort
   joined: boolean; // has signed in at least once (false = imported, never joined)
   ```
4. In `toMatch`, after `    pilotPartner: c.pilot_partner === true,` add:
   ```ts
       rankGroup: c.rank_group ?? 0,
       sameCohort: c.cohort_group === 0,
       joined: Boolean(c.auth_user_id),
   ```
5. Replace
   ```ts
     scored.sort((a, b) => b.score - a.score);

     // Pilot partners pinned to the front of this batch: same domain as the
     // request, not flagged by past partners, best score first.
     const rd = toCanonicalDomain(request.role_domain);
   ```
   with
   ```ts
     // Order: people in the request's role first; within that, the requester's
     // cohort → other members → imported list (spec 2026-12-11); then score.
     const rd = toCanonicalDomain(request.role_domain);
     for (const e of scored) {
       const c = e.learner;
       const roleMatch = !rd || candidatePrimaryDomain(c) === rd || candidateRoleDomain(c) === rd;
       const g: CohortGroup = cohortGroup(requester.peer_cohort_id ?? null, c);
       c.cohort_group = g;
       c.rank_group = rankGroup(roleMatch, g);
     }
     scored.sort((a, b) => (a.learner.rank_group ?? 0) - (b.learner.rank_group ?? 0) || b.score - a.score);

     // Pilot partners pinned to the front of this batch: same domain as the
     // request, not flagged by past partners, best group/score first.
   ```
6. Replace `      .sort((a, b) => b.finalScore - a.finalScore);` (the `aiMatches` sort) with
   `      .sort((a, b) => a.rankGroup - b.rankGroup || b.finalScore - a.finalScore);`

`app/matches/types.ts` — in `UiMatch`, after `  pilotPartner?: boolean;` add:

```ts
  // Cohort ordering + labels (optional: lists cached before 0031 lack them).
  rankGroup?: number;
  sameCohort?: boolean;
  joined?: boolean;
```

`app/matches/match-card.tsx` — directly after the closing `)}` of the `{match.pilotPartner && (…)}` badge block, add:

```tsx
            {match.sameCohort && (
              <span className="inline-flex items-center rounded-sm bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary">
                Your cohort
              </span>
            )}
            {match.joined === false && (
              <span
                className="inline-flex items-center rounded-sm bg-surface-muted px-2 py-0.5 text-[11px] font-semibold text-subtle"
                title="They haven't signed in to IK Peer Mocks yet — they'll get an email invite and may not reply"
              >
                Hasn&apos;t joined yet
              </span>
            )}
```

`app/requests/suggestions-panel.tsx` — add `import { compareSuggestions } from "@/lib/matching/cohort-order";` with the other imports, and replace the `visible` sort block

```ts
      ? result.tiers
          .flat()
          // IK pilot partners first (a fixed rule), then by score.
          .sort((a, b) => Number(b.pilotPartner === true) - Number(a.pilotPartner === true) || b.finalScore - a.finalScore)
      : [];
```

with

```ts
      ? result.tiers
          .flat()
          // Pilot partners first, then role/cohort group, then score (fixed rules).
          .sort(compareSuggestions)
      : [];
```

- [ ] **Step 6: Type-check, lint, re-run both checks**

Run: `npx tsc --noEmit -p .` (expect exit 0); `npx eslint lib/matching app/matches app/requests/suggestions-panel.tsx` (no errors); `node scripts/checks/cohort-order.check.mts` and `node scripts/checks/cohorts.check.mts` (both pass).

- [ ] **Step 7: Commit (when asked)** — files above + "Suggestions: role first, then own cohort, other members, imported list".

---

### Task 4: Join flow (`/join/<code>`, sign-in hand-off, Home)

**Files:**
- Create: `lib/peer-cohort.ts`, `app/join/[code]/page.tsx`, `app/join/join-intent.tsx`, `app/join/join-cohort-button.tsx`, `app/join/actions.ts`, `app/join/complete/route.ts`
- Modify: `components/nav/nav-config.tsx`, `app/home/page.tsx`

**Interfaces:**
- Consumes: `join_cohort` RPC (Task 2); `normalizeJoinCode`, `isUuid`, `encodeJoinIntent`, `parseJoinIntent`, `buildJoinUrl`, `JOIN_INTENT_COOKIE`, `JOIN_INTENT_MAX_AGE` (Task 2); `ensureLearner` (`lib/account-setup.ts`).
- Produces: `getMyCohort(supabase): Promise<MyCohort | null>` where `type MyCohort = { learnerId: string; cohort: { id: string; name: string; join_code: string; link_active: boolean } | null }`; `sortBoardCohortFirst<T extends { request_id: string }>(rows: T[], cohortId: string): Promise<T[]>`; server action `joinCohortAction(code: string, by: string | null, move: boolean): Promise<JoinResult>` with `type JoinResult = { ok: boolean; reason?: string; message?: string; cohortName?: string }`.

- [ ] **Step 1: `lib/peer-cohort.ts` (server)**

```ts
import type { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

// SERVER-ONLY helpers for peer cohorts (spec 2026-12-11).

type ServerClient = Awaited<ReturnType<typeof createClient>>;

export type MyCohort = {
  learnerId: string;
  cohort: { id: string; name: string; join_code: string; link_active: boolean } | null;
};

// The signed-in learner's own cohort (own-row read + the member-read policy on
// peer_cohort). null when there's no learner row yet.
export async function getMyCohort(supabase: ServerClient): Promise<MyCohort | null> {
  const { data } = await supabase.from("learner").select("id, peer_cohort_id").limit(1);
  const me = data?.[0] as { id: string; peer_cohort_id: string | null } | undefined;
  if (!me) return null;
  if (!me.peer_cohort_id) return { learnerId: me.id, cohort: null };
  const { data: c } = await supabase
    .from("peer_cohort")
    .select("id, name, join_code, link_active")
    .eq("id", me.peer_cohort_id)
    .maybeSingle();
  return { learnerId: me.id, cohort: (c as MyCohort["cohort"]) ?? null };
}

// Browse: open requests whose owner is in the viewer's cohort come first; the
// rest keep their order. Owners are looked up with the service-role client (the
// board feed doesn't expose them); nothing extra reaches the browser.
export async function sortBoardCohortFirst<T extends { request_id: string }>(
  rows: T[],
  cohortId: string,
): Promise<T[]> {
  if (rows.length === 0) return rows;
  const admin = createAdminClient();
  const { data: reqs } = await admin
    .from("request")
    .select("id, requester_id")
    .in("id", rows.map((r) => r.request_id));
  const ownerOf = new Map(
    ((reqs as Array<{ id: string; requester_id: string }> | null) ?? []).map((r) => [r.id, r.requester_id]),
  );
  const owners = [...new Set(ownerOf.values())];
  const inCohort = new Set<string>();
  if (owners.length > 0) {
    const { data: ls } = await admin.from("learner").select("id").in("id", owners).eq("peer_cohort_id", cohortId);
    for (const l of (ls as Array<{ id: string }> | null) ?? []) inCohort.add(l.id);
  }
  const same = (r: T) => inCohort.has(ownerOf.get(r.request_id) ?? "");
  return [...rows.filter(same), ...rows.filter((r) => !same(r))];
}
```

- [ ] **Step 2: `app/join/actions.ts` (join action; the invite action is added in Task 5)**

```ts
"use server";

import { createClient } from "@/utils/supabase/server";
import { isUuid, normalizeJoinCode } from "@/lib/cohorts";

export type JoinResult = { ok: boolean; reason?: string; message?: string; cohortName?: string };

const JOIN_MESSAGES: Record<string, string> = {
  inactive: "This join link isn't active. Ask whoever shared it for a new one.",
  not_allowed: "Your account can't join a cohort right now.",
  no_learner: "Please sign in again.",
  needs_move: "You're in another cohort — reload this page to move.",
};

// Signed-in learner joins (or moves to) the cohort behind a join code.
export async function joinCohortAction(code: string, by: string | null, move: boolean): Promise<JoinResult> {
  const c = normalizeJoinCode(code);
  if (!c) return { ok: false, reason: "inactive", message: JOIN_MESSAGES.inactive };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("join_cohort", {
    p_code: c,
    p_by: isUuid(by) ? by : null,
    p_move: move,
  });
  if (error) return { ok: false, reason: "error", message: "Couldn't join. Please try again." };
  const r = data as { ok: boolean; reason?: string; cohort_name?: string };
  if (r.ok || r.reason === "already_member") return { ok: true, cohortName: r.cohort_name };
  return {
    ok: false,
    reason: r.reason,
    message: JOIN_MESSAGES[r.reason ?? ""] ?? "Couldn't join. Please try again.",
  };
}
```

- [ ] **Step 3: `app/join/join-intent.tsx` (remembers the link through sign-in)**

```tsx
"use client";

import { useEffect } from "react";
import { JOIN_INTENT_COOKIE, JOIN_INTENT_MAX_AGE, encodeJoinIntent } from "@/lib/cohorts";

// Signed-out visitors: remember which join link they opened, so after Google /
// email sign-in Home can finish joining (via /join/complete). Not sensitive:
// it only holds the join code and the inviter's id.
export function JoinIntent({ code, by }: { code: string; by: string | null }) {
  useEffect(() => {
    const secure = window.location.protocol === "https:" ? "; secure" : "";
    document.cookie =
      `${JOIN_INTENT_COOKIE}=${encodeURIComponent(encodeJoinIntent(code, by))}` +
      `; path=/; max-age=${JOIN_INTENT_MAX_AGE}; samesite=lax${secure}`;
  }, [code, by]);
  return null;
}
```

- [ ] **Step 4: `app/join/join-cohort-button.tsx`**

```tsx
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, buttonClasses } from "@/components/ui/button";
import { joinCohortAction } from "./actions";

export function JoinCohortButton({
  code,
  by,
  mode,
  cohortName,
  currentName,
}: {
  code: string;
  by: string | null;
  mode: "join" | "move" | "already";
  cohortName: string;
  currentName: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (mode === "already") {
    return (
      <div className="mt-6">
        <p className="text-sm text-muted">You&apos;re already in {cohortName}.</p>
        <Link href="/home" className={`${buttonClasses("primary", "lg")} mt-4 w-full`}>
          Go to your home
        </Link>
      </div>
    );
  }

  async function go() {
    setBusy(true);
    setMsg(null);
    const r = await joinCohortAction(code, by, mode === "move");
    setBusy(false);
    if (r.ok) router.push("/home?joined=1");
    else setMsg(r.message ?? "Couldn't join. Please try again.");
  }

  return (
    <div className="mt-6">
      {mode === "move" && (
        <p className="mb-4 text-sm text-muted">
          You&apos;re in <strong className="text-foreground">{currentName ?? "another cohort"}</strong> now. You can
          be in one cohort at a time.
        </p>
      )}
      <Button variant="primary" size="lg" className="w-full" disabled={busy} onClick={go}>
        {busy ? "Joining…" : mode === "move" ? `Move to ${cohortName}` : `Join ${cohortName}`}
      </Button>
      {mode === "move" && (
        <Link href="/home" className={`${buttonClasses("secondary", "lg")} mt-3 w-full`}>
          Stay in {currentName ?? "my cohort"}
        </Link>
      )}
      {msg && <p className="mt-3 text-sm text-danger">{msg}</p>}
    </div>
  );
}
```

- [ ] **Step 5: `app/join/[code]/page.tsx`**

```tsx
import Link from "next/link";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buttonClasses } from "@/components/ui/button";
import { Wordmark } from "@/components/nav/app-shell";
import SignInButton from "../../sign-in-button";
import { isUuid, normalizeJoinCode } from "@/lib/cohorts";
import { ensureLearner } from "@/lib/account-setup";
import { getMyCohort } from "@/lib/peer-cohort";
import { JoinIntent } from "../join-intent";
import { JoinCohortButton } from "../join-cohort-button";

export const metadata = { title: "Join — IK Peer Mocks" };

export default async function JoinPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ by?: string }>;
}) {
  const { code: rawCode } = await params;
  const { by: rawBy } = await searchParams;
  const code = normalizeJoinCode(rawCode);
  const by = isUuid(rawBy) ? rawBy : null;

  // The cohort behind this code (name + whether the link is on). Read with the
  // service-role client because the visitor may be signed out.
  const cohort = code
    ? ((await createAdminClient().from("peer_cohort").select("id, name, link_active").eq("join_code", code).maybeSingle())
        .data as { id: string; name: string; link_active: boolean } | null)
    : null;
  const active = cohort?.link_active === true;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let body: React.ReactNode;
  if (!cohort || !active || !code) {
    body = (
      <>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
          This join link isn&apos;t active
        </h1>
        <p className="mt-2 text-sm text-muted">
          Ask whoever shared it for a new one. You can still sign in and use IK Peer Mocks without a cohort.
        </p>
        {user ? (
          <Link href="/home" className={`${buttonClasses("primary", "lg")} mt-6 w-full`}>
            Go to your home
          </Link>
        ) : (
          <SignInButton />
        )}
      </>
    );
  } else if (!user) {
    body = (
      <>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">You&apos;re invited</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-foreground">Join {cohort.name}</h1>
        <p className="mt-2 text-sm text-muted">
          Practise 90-minute mock interviews with your cohort and other IK learners. Sign in to join.
        </p>
        <JoinIntent code={code} by={by} />
        <SignInButton />
      </>
    );
  } else {
    const setup = await ensureLearner(supabase);
    const mine = setup.ok ? await getMyCohort(supabase) : null;
    const current = mine?.cohort ?? null;
    const mode = current?.id === cohort.id ? "already" : current ? "move" : "join";
    body = (
      <>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">You&apos;re invited</p>
        <h1 className="mt-1 font-display text-2xl font-semibold tracking-tight text-foreground">Join {cohort.name}</h1>
        <p className="mt-2 text-sm text-muted">
          Your cohort shows up first in suggestions and on Browse, and you can invite classmates.
        </p>
        <JoinCohortButton code={code} by={by} mode={mode} cohortName={cohort.name} currentName={current?.name ?? null} />
      </>
    );
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 inline-block rounded-md bg-sidebar px-4 py-2.5">
          <Wordmark />
        </div>
        {body}
      </div>
    </main>
  );
}
```

- [ ] **Step 6: `app/join/complete/route.ts` (finish joining after sign-in)**

```ts
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { ensureLearner } from "@/lib/account-setup";
import { JOIN_INTENT_COOKIE, buildJoinUrl, parseJoinIntent } from "@/lib/cohorts";

// Home sends a freshly signed-in user here when a join link was opened before
// sign-in (cookie set by JoinIntent). Joins, clears the cookie, then goes Home
// (or back to the join page to confirm a move between cohorts).
export async function GET(request: NextRequest) {
  const { origin } = new URL(request.url);
  const intent = parseJoinIntent(request.cookies.get(JOIN_INTENT_COOKIE)?.value);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(`${origin}/`);

  let dest = `${origin}/home`;
  if (intent) {
    const setup = await ensureLearner(supabase);
    if (setup.ok) {
      const { data } = await supabase.rpc("join_cohort", { p_code: intent.code, p_by: intent.by, p_move: false });
      const r = data as { ok: boolean; reason?: string } | null;
      if (r?.ok) dest = `${origin}/home?joined=1`;
      else if (r?.reason === "needs_move") dest = buildJoinUrl(origin, intent.code, intent.by);
    }
  }
  const res = NextResponse.redirect(dest);
  res.cookies.set(JOIN_INTENT_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
```

- [ ] **Step 7: Shell-less `/join` + Home hand-off**

`components/nav/nav-config.tsx` — change `const BARE_PREFIXES = ["/auth", "/consent", "/onboarding", "/admin"];` to `const BARE_PREFIXES = ["/auth", "/consent", "/onboarding", "/admin", "/join"];`.

`app/home/page.tsx`:
- Add imports: `import { cookies } from "next/headers";` and `import { JOIN_INTENT_COOKIE } from "@/lib/cohorts";`.
- Replace
  ```ts
    if (!setup.ok) return <SetupPending />;

    // Profile not yet confirmed -> send them to onboarding (the row now exists, so
  ```
  with
  ```ts
    if (!setup.ok) return <SetupPending />;

    // A cohort join link was opened before signing in: finish joining first.
    if ((await cookies()).get(JOIN_INTENT_COOKIE)) redirect("/join/complete");

    // Profile not yet confirmed -> send them to onboarding (the row now exists, so
  ```
(The cohort line, welcome notice and invite panel are added in Task 5.)

- [ ] **Step 8: Type-check + lint + build**

`npx tsc --noEmit -p .` → exit 0; `npx eslint app/join lib/peer-cohort.ts app/home components/nav` → no errors; build command (Global Constraints) → "Compiled successfully", route list contains `/join/[code]` and `/join/complete`.

- [ ] **Step 9: Commit (when asked)** — "Join links: /join page, sign-in hand-off, move between cohorts".

---

### Task 5: Invite classmates (copy link + emailed invites) on Home and Settings

**Files:**
- Modify: `lib/email/templates.ts`, `app/join/actions.ts`, `app/home/page.tsx`, `app/settings/page.tsx`
- Create: `app/join/invite-classmates.tsx`

**Interfaces:**
- Consumes: `getMyCohort` (Task 4), `parseInviteEmails`, `buildJoinUrl`, `appUrl`, `INVITES_PER_DAY` (Task 2), `requireConsent` (`lib/consent.ts`), `sendEmail` (`lib/email/client.ts`), `maybeConsentRedirect` (`lib/consent-redirect.ts`).
- Produces: `cohortInvite({ inviterName, cohortName, joinUrl }): Email`; server action `inviteClassmates(emailsText: string): Promise<InviteResult>` with `type InviteResult = { ok: boolean; reason?: string; message?: string; sent: string[]; invalid: string[]; overLimit: string[]; remaining: number }`; client `InviteClassmates({ cohortName: string; inviteUrl: string | null })`.

- [ ] **Step 1: Email template**

`lib/email/templates.ts` — replace the `layout` function with a version that accepts a footer, and add `cohortInvite` at the end of the file:

```ts
function layout(
  bodyHtml: string,
  footer = "You're receiving this because you use IK Peer Mocks.",
): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;color:#0f172a;line-height:1.5;">
  <h1 style="font-size:18px;color:#0f172a;margin:0 0 16px;">IK Peer Mocks</h1>
  ${bodyHtml}
  <p style="font-size:12px;color:#64748b;margin-top:28px;border-top:1px solid #e2e8f0;padding-top:12px;">${esc(footer)}</p>
</div>`;
}
```

```ts
export function cohortInvite(p: { inviterName: string; cohortName: string; joinUrl: string }): Email {
  const subject = `${p.inviterName} invited you to practise mock interviews`;
  const html = layout(
    `<p>Hi,</p>
     <p><strong>${esc(p.inviterName)}</strong> invited you to join <strong>${esc(p.cohortName)}</strong> on IK Peer Mocks — 90-minute mock interviews with Interview Kickstart peers, matched to your role and time zone.</p>
     ${button(p.joinUrl, `Join ${p.cohortName}`)}
     <p style="font-size:13px;color:#475569;">If you weren't expecting this, you can ignore it.</p>`,
    "You're receiving this because an IK Peer Mocks member entered your email address.",
  );
  const text = `${p.inviterName} invited you to join ${p.cohortName} on IK Peer Mocks — 90-minute mock interviews with Interview Kickstart peers, matched to your role and time zone.

Join: ${p.joinUrl}

If you weren't expecting this, you can ignore it.`;
  return { subject, html, text };
}
```

- [ ] **Step 2: Invite server action** — append to `app/join/actions.ts` (and add the imports at the top of the file):

```ts
import { after } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireConsent } from "@/lib/consent";
import { sendEmail } from "@/lib/email/client";
import { cohortInvite } from "@/lib/email/templates";
import { INVITES_PER_DAY, appUrl, buildJoinUrl, parseInviteEmails } from "@/lib/cohorts";
import { getMyCohort } from "@/lib/peer-cohort";
```

```ts
export type InviteResult = {
  ok: boolean;
  reason?: string;
  message?: string;
  sent: string[];
  invalid: string[];
  overLimit: string[];
  remaining: number;
};

// Member emails a fixed invite (with their personal join link) to up to
// INVITES_PER_DAY addresses per rolling 24h. Logged in peer_cohort_invite.
// Emails go out after the response (best-effort, test-mode aware).
export async function inviteClassmates(emailsText: string): Promise<InviteResult> {
  const none = { sent: [] as string[], invalid: [] as string[], overLimit: [] as string[], remaining: 0 };
  const supabase = await createClient();
  const gate = await requireConsent(supabase);
  if (!gate.ok) return { ok: false, reason: gate.reason, ...none };

  const mine = await getMyCohort(supabase);
  const cohort = mine?.cohort ?? null;
  if (!mine || !cohort) {
    return { ok: false, reason: "no_cohort", message: "Join a cohort first to invite classmates.", ...none };
  }
  if (!cohort.link_active) {
    return { ok: false, reason: "link_off", message: "Your cohort's join link is turned off, so invites are paused.", ...none };
  }

  const { valid, invalid } = parseInviteEmails(emailsText);
  if (valid.length === 0) {
    return { ok: false, reason: "no_emails", message: "Enter at least one valid email address.", ...none, invalid };
  }

  const admin = createAdminClient();
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const { count } = await admin
    .from("peer_cohort_invite")
    .select("*", { count: "exact", head: true })
    .eq("inviter_learner_id", mine.learnerId)
    .gte("created_at", since);
  const left = Math.max(0, INVITES_PER_DAY - (count ?? 0));
  const toSend = valid.slice(0, left);
  const overLimit = valid.slice(left);
  if (toSend.length === 0) {
    return {
      ok: false,
      reason: "limit",
      message: `You've sent ${INVITES_PER_DAY} invites in the last 24 hours. Try again tomorrow.`,
      sent: [],
      invalid,
      overLimit,
      remaining: 0,
    };
  }

  const { error } = await admin.from("peer_cohort_invite").insert(
    toSend.map((email) => ({ peer_cohort_id: cohort.id, inviter_learner_id: mine.learnerId, email })),
  );
  if (error) return { ok: false, reason: "error", message: "Couldn't send invites. Please try again.", ...none, invalid };

  const { data: me } = await supabase.from("learner").select("full_name, participation_mode").limit(1);
  const row = me?.[0] as { full_name: string | null; participation_mode: string | null } | undefined;
  const inviterName =
    row?.participation_mode === "anonymous" ? "An IK Peer Mocks member" : (row?.full_name ?? "").trim() || "A classmate";
  const joinUrl = buildJoinUrl(appUrl(), cohort.join_code, mine.learnerId);
  const cohortName = cohort.name;
  after(async () => {
    for (const to of toSend) {
      const t = cohortInvite({ inviterName, cohortName, joinUrl });
      await sendEmail({ to, subject: t.subject, html: t.html, text: t.text });
    }
  });

  return { ok: true, sent: toSend, invalid, overLimit, remaining: left - toSend.length };
}
```

- [ ] **Step 3: `app/join/invite-classmates.tsx`**

```tsx
"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { maybeConsentRedirect } from "@/lib/consent-redirect";
import { INVITES_PER_DAY } from "@/lib/cohorts";
import { inviteClassmates, type InviteResult } from "./actions";

// "Your cohort: X · Invite classmates" — copy a personal join link or email
// invites (fixed text). Shown on Home and in Settings for cohort members.
export function InviteClassmates({ cohortName, inviteUrl }: { cohortName: string; inviteUrl: string | null }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [emails, setEmails] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<InviteResult | null>(null);

  async function copy() {
    if (!inviteUrl) return;
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function send() {
    setBusy(true);
    setResult(null);
    const r = await inviteClassmates(emails);
    setBusy(false);
    if (maybeConsentRedirect(r.reason)) return;
    setResult(r);
    if (r.ok) setEmails("");
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="text-sm text-muted">
          Your cohort: <span className="font-semibold text-foreground">{cohortName}</span>
        </p>
        {inviteUrl ? (
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            className="text-sm font-semibold text-primary hover:underline"
          >
            Invite classmates
          </button>
        ) : (
          <p className="text-xs text-subtle">Invites are paused (your cohort&apos;s join link is off).</p>
        )}
      </div>

      {open && inviteUrl && (
        <div className="mt-3 rounded-md border border-border bg-surface p-4">
          <p className="text-sm font-semibold text-foreground">Share your link</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-sm bg-surface-muted px-2 py-1.5 text-xs text-muted">
              {inviteUrl}
            </code>
            <Button variant="secondary" size="sm" onClick={copy}>
              {copied ? "Copied" : "Copy link"}
            </Button>
          </div>

          <label htmlFor="invite-emails" className="mt-4 block text-sm font-semibold text-foreground">
            Or email them an invite
          </label>
          <p className="text-xs text-subtle">
            Up to {INVITES_PER_DAY} a day. Separate addresses with commas or new lines.
          </p>
          <textarea
            id="invite-emails"
            rows={3}
            value={emails}
            onChange={(e) => setEmails(e.target.value)}
            placeholder="name@example.com"
            className="mt-2 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-ring"
          />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button variant="primary" size="sm" disabled={busy || !emails.trim()} onClick={send}>
              {busy ? "Sending…" : "Send invites"}
            </Button>
            {result && <InviteSummary r={result} />}
          </div>
        </div>
      )}
    </div>
  );
}

function InviteSummary({ r }: { r: InviteResult }) {
  const parts: string[] = [];
  if (!r.ok && r.message) parts.push(r.message);
  if (r.sent.length) parts.push(`Sent to ${r.sent.length} ${r.sent.length === 1 ? "person" : "people"}.`);
  if (r.invalid.length) parts.push(`Skipped (not valid): ${r.invalid.join(", ")}.`);
  if (r.overLimit.length) parts.push(`Not sent (daily limit): ${r.overLimit.join(", ")}.`);
  return <p className={r.ok ? "text-xs text-muted" : "text-xs text-danger"}>{parts.join(" ")}</p>;
}
```

- [ ] **Step 4: Home — cohort line, welcome notice, invite panel**

`app/home/page.tsx`:
- Add imports: `import { getMyCohort } from "@/lib/peer-cohort";`, `import { appUrl, buildJoinUrl } from "@/lib/cohorts";` (merge with the `JOIN_INTENT_COOKIE` import from Task 4), `import { InviteClassmates } from "../join/invite-classmates";`.
- Change the signature `export default async function HomePage() {` to
  ```ts
  export default async function HomePage({
    searchParams,
  }: {
    searchParams: Promise<{ joined?: string }>;
  }) {
    const { joined } = await searchParams;
  ```
- After `const data = await getHomeData(supabase);` and its `if (!data) return <SetupPending />;`, add:
  ```ts
    const mine = await getMyCohort(supabase);
    const myCohort = mine?.cohort ?? null;
  ```
- Directly after the `</h1>` of the greeting, add:
  ```tsx
        {myCohort && (
          <div className="mt-3">
            {joined === "1" && (
              <p className="mb-3 rounded-md border border-primary/30 bg-primary-soft px-4 py-3 text-sm text-foreground">
                Welcome to <strong>{myCohort.name}</strong>! Your cohort shows up first in suggestions and on Browse.
              </p>
            )}
            <InviteClassmates
              cohortName={myCohort.name}
              inviteUrl={myCohort.link_active && mine ? buildJoinUrl(appUrl(), myCohort.join_code, mine.learnerId) : null}
            />
          </div>
        )}
  ```

- [ ] **Step 5: Settings — Your cohort card**

`app/settings/page.tsx`:
- Add imports: `import { getMyCohort } from "@/lib/peer-cohort";`, `import { appUrl, buildJoinUrl } from "@/lib/cohorts";`, `import { InviteClassmates } from "../join/invite-classmates";`.
- After `if (!me) redirect("/onboarding");` add `const mine = await getMyCohort(supabase);`.
- Before the `Privacy & participation` `<section className="mt-8">`, add:
  ```tsx
        <section className="mt-8">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-subtle">Your cohort</h2>
          <Card className="mt-3">
            {mine?.cohort ? (
              <InviteClassmates
                cohortName={mine.cohort.name}
                inviteUrl={mine.cohort.link_active ? buildJoinUrl(appUrl(), mine.cohort.join_code, mine.learnerId) : null}
              />
            ) : (
              <p className="text-sm text-muted">
                You&apos;re not in a cohort. Ask IK or a classmate for a join link.
              </p>
            )}
          </Card>
        </section>
  ```

- [ ] **Step 6: Type-check, lint, render the email once**

`npx tsc --noEmit -p .` → 0; `npx eslint app/join app/home app/settings lib/email` → clean. Render check:

```bash
node -e "import('file:///C:/Users/Admin/Downloads/ik-peer-mocks/lib/email/templates.ts').then(t=>{const e=t.cohortInvite({inviterName:'Pat',cohortName:'Test cohort',joinUrl:'https://x/join/ABCDEFGH'});console.log(e.subject);console.log(e.text)})"
```

Expected: subject `Pat invited you to practise mock interviews`; text contains `Join: https://x/join/ABCDEFGH`.

- [ ] **Step 7: Commit (when asked)** — "Invite classmates: personal link + up to 10 emailed invites a day".

---

### Task 6: Browse shows your cohort's requests first

**Files:** Modify `app/browse/page.tsx`.

**Interfaces:** Consumes `sortBoardCohortFirst` (Task 4).

- [ ] **Step 1: Edit**

- Add `import { sortBoardCohortFirst } from "@/lib/peer-cohort";`.
- Replace `const { data: learners } = await supabase.from("learner").select("id, timezone");` with `const { data: learners } = await supabase.from("learner").select("id, timezone, peer_cohort_id");`.
- Replace `const requests = (boardData as BoardRequest[] | null) ?? [];` with:
  ```ts
    const board = (boardData as BoardRequest[] | null) ?? [];
    const myCohortId = (learners[0].peer_cohort_id as string | null) ?? null;
    // Requests from the viewer's cohort first (spec 2026-12-11); rest unchanged.
    const requests = myCohortId ? await sortBoardCohortFirst(board, myCohortId) : board;
  ```

- [ ] **Step 2: Type-check + lint** — `npx tsc --noEmit -p .`; `npx eslint app/browse lib/peer-cohort.ts`.
- [ ] **Step 3: Commit (when asked)** — "Browse: your cohort's requests first".

---

### Task 7: Admin — Cohorts tab, cohort page, learner cohort, directory filter

**Files:**
- Create: `lib/admin/cohorts.ts`, `app/admin/cohort-actions.ts`, `app/admin/cohorts/page.tsx`, `app/admin/cohorts/create-cohort-form.tsx`, `app/admin/cohorts/[id]/page.tsx`, `app/admin/cohorts/[id]/cohort-link-controls.tsx`, `app/admin/learners/[id]/learner-cohort-select.tsx`
- Modify: `lib/admin/audit.ts`, `app/admin/admin-nav.tsx`, `lib/admin/data.ts`, `app/admin/learners/page.tsx`, `app/admin/learners/[id]/page.tsx`

**Interfaces:**
- Consumes: `generateJoinCode`, `buildJoinUrl`, `appUrl` (Task 2); `requireAdmin`, `requireAdminAction` (`lib/admin/guard.ts`); `logAdmin` (`lib/admin/audit.ts`); `AdminMgmtResult` (`app/admin/actions.ts`); `adminTime` (`lib/admin/format.ts`).
- Produces: `cohortOptions(): Promise<Array<{ id: string; name: string }>>`, `listCohorts(): Promise<CohortSummary[]>`, `getCohortDetail(id): Promise<{ cohort: CohortSummary; members: CohortMember[] } | null>`; actions `createCohort(name): Promise<AdminMgmtResult & { id?: string }>`, `setCohortLink(cohortId, action: "off" | "on" | "new"): Promise<AdminMgmtResult>`, `moveLearnerCohort(learnerId, cohortId: string | null): Promise<AdminMgmtResult>`; `listLearners` option `cohortId?: string`; `DirectoryRow.peer_cohort_id`.

- [ ] **Step 1: Audit actions + nav**

`lib/admin/audit.ts` — after the `  | "unset_pilot_partner"` line add:

```ts
  // Peer cohorts (0031)
  | "view_cohorts"
  | "create_cohort"
  | "set_cohort_link"
  | "move_learner_cohort"
```

`app/admin/admin-nav.tsx` — in `ITEMS`, after the Learners entry add `{ href: "/admin/cohorts", label: "Cohorts", exact: false },`.

- [ ] **Step 2: `lib/admin/cohorts.ts`**

```ts
import { createAdminClient } from "@/lib/supabase/admin";

// Admin-only reads for peer cohorts (service role, behind the admin gate).

type Admin = ReturnType<typeof createAdminClient>;

export type CohortSummary = {
  id: string;
  name: string;
  join_code: string;
  link_active: boolean;
  created_at: string;
  members: number;
  completedMocks: number;
  invitesSent: number;
};

export type CohortMember = {
  id: string;
  full_name: string | null;
  email: string | null;
  joined_at: string | null;
  invited_by: string | null;
  mocks_done: number;
};

type SessionPair = { requester_learner_id: string; partner_learner_id: string };

async function completedSessionsOf(admin: Admin, ids: string[]): Promise<SessionPair[]> {
  if (ids.length === 0) return [];
  const list = ids.join(",");
  const { data } = await admin
    .from("session")
    .select("requester_learner_id, partner_learner_id")
    .eq("status", "completed")
    .or(`requester_learner_id.in.(${list}),partner_learner_id.in.(${list})`);
  return (data as SessionPair[] | null) ?? [];
}

export async function cohortOptions(): Promise<Array<{ id: string; name: string }>> {
  const { data } = await createAdminClient()
    .from("peer_cohort")
    .select("id, name")
    .order("created_at", { ascending: false });
  return (data as Array<{ id: string; name: string }> | null) ?? [];
}

export async function listCohorts(): Promise<CohortSummary[]> {
  const admin = createAdminClient();
  const [{ data: cohorts }, { data: members }, { data: invites }] = await Promise.all([
    admin.from("peer_cohort").select("id, name, join_code, link_active, created_at").order("created_at", { ascending: false }),
    admin.from("learner").select("id, peer_cohort_id").not("peer_cohort_id", "is", null),
    admin.from("peer_cohort_invite").select("peer_cohort_id"),
  ]);
  const memberRows = (members as Array<{ id: string; peer_cohort_id: string }> | null) ?? [];
  const inviteRows = (invites as Array<{ peer_cohort_id: string }> | null) ?? [];
  const cohortOf = new Map(memberRows.map((m) => [m.id, m.peer_cohort_id]));

  const mocks = new Map<string, number>();
  for (const s of await completedSessionsOf(admin, memberRows.map((m) => m.id))) {
    const cs = new Set(
      [cohortOf.get(s.requester_learner_id), cohortOf.get(s.partner_learner_id)].filter(Boolean) as string[],
    );
    for (const c of cs) mocks.set(c, (mocks.get(c) ?? 0) + 1);
  }
  const countIn = (rows: Array<{ peer_cohort_id: string }>, id: string) =>
    rows.filter((r) => r.peer_cohort_id === id).length;

  type Base = Omit<CohortSummary, "members" | "completedMocks" | "invitesSent">;
  return ((cohorts as Base[] | null) ?? []).map((c) => ({
    ...c,
    members: countIn(memberRows, c.id),
    completedMocks: mocks.get(c.id) ?? 0,
    invitesSent: countIn(inviteRows, c.id),
  }));
}

export async function getCohortDetail(
  id: string,
): Promise<{ cohort: CohortSummary; members: CohortMember[] } | null> {
  const cohort = (await listCohorts()).find((c) => c.id === id);
  if (!cohort) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("learner")
    .select("id, full_name, email, peer_cohort_joined_at, invited_by_learner_id")
    .eq("peer_cohort_id", id)
    .order("peer_cohort_joined_at", { ascending: true });
  const rows =
    (data as Array<{
      id: string;
      full_name: string | null;
      email: string | null;
      peer_cohort_joined_at: string | null;
      invited_by_learner_id: string | null;
    }> | null) ?? [];

  const inviterIds = [...new Set(rows.map((r) => r.invited_by_learner_id).filter(Boolean) as string[])];
  const inviterRows = inviterIds.length
    ? (((await admin.from("learner").select("id, full_name").in("id", inviterIds)).data as Array<{
        id: string;
        full_name: string | null;
      }> | null) ?? [])
    : [];
  const inviterName = new Map(inviterRows.map((l) => [l.id, l.full_name]));

  const done = new Map<string, number>();
  for (const s of await completedSessionsOf(admin, rows.map((r) => r.id))) {
    for (const p of [s.requester_learner_id, s.partner_learner_id]) done.set(p, (done.get(p) ?? 0) + 1);
  }

  return {
    cohort,
    members: rows.map((r) => ({
      id: r.id,
      full_name: r.full_name,
      email: r.email,
      joined_at: r.peer_cohort_joined_at,
      invited_by: r.invited_by_learner_id ? (inviterName.get(r.invited_by_learner_id) ?? "—") : null,
      mocks_done: done.get(r.id) ?? 0,
    })),
  };
}
```

- [ ] **Step 3: `app/admin/cohort-actions.ts`**

```ts
"use server";

import { randomInt } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdminAction } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";
import { generateJoinCode } from "@/lib/cohorts";
import type { AdminMgmtResult } from "./actions";

const newCode = () => generateJoinCode((max) => randomInt(max));

// Create a cohort with a fresh join code (retries on the rare code clash).
export async function createCohort(nameRaw: string): Promise<AdminMgmtResult & { id?: string }> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };
  const name = (nameRaw ?? "").trim().replace(/\s+/g, " ");
  if (name.length < 1 || name.length > 80) {
    return { ok: false, message: "Give the cohort a name (up to 80 characters)." };
  }
  const admin = createAdminClient();
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await admin
      .from("peer_cohort")
      .insert({ name, join_code: newCode(), created_by_learner_id: gate.ctx.learnerId })
      .select("id")
      .single();
    if (!error && data) {
      const id = data.id as string;
      await logAdmin(gate.ctx.learnerId, "create_cohort", { targetType: "peer_cohort", targetId: id, detail: { name } });
      return { ok: true, message: `Created ${name}.`, id };
    }
    if (error && error.code !== "23505") return { ok: false, message: `Couldn't create: ${error.message}` };
  }
  return { ok: false, message: "Couldn't create a unique link. Please try again." };
}

// Turn a cohort's join link off/on, or replace it (old code stops working).
export async function setCohortLink(cohortId: string, action: "off" | "on" | "new"): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };
  const patch =
    action === "off"
      ? { link_active: false }
      : action === "on"
        ? { link_active: true }
        : { link_active: true, join_code: newCode() };
  const { error } = await createAdminClient().from("peer_cohort").update(patch).eq("id", cohortId);
  if (error) {
    return {
      ok: false,
      message: error.code === "23505" ? "That new link clashed with another — try again." : `Couldn't update: ${error.message}`,
    };
  }
  await logAdmin(gate.ctx.learnerId, "set_cohort_link", { targetType: "peer_cohort", targetId: cohortId, detail: { action } });
  return {
    ok: true,
    message: action === "off" ? "Link turned off." : action === "on" ? "Link turned on." : "New link made. The old one no longer works.",
  };
}

// Move a learner to another cohort, or remove them from their cohort (null).
export async function moveLearnerCohort(learnerId: string, cohortId: string | null): Promise<AdminMgmtResult> {
  const gate = await requireAdminAction();
  if (!gate.ok) return { ok: false, message: "Not authorized." };
  const admin = createAdminClient();
  const { data: l } = await admin.from("learner").select("id, deleted_at").eq("id", learnerId).maybeSingle();
  if (!l || (l as { deleted_at: string | null }).deleted_at) return { ok: false, message: "That learner wasn't found." };
  if (cohortId) {
    const { data: c } = await admin.from("peer_cohort").select("id").eq("id", cohortId).maybeSingle();
    if (!c) return { ok: false, message: "That cohort wasn't found." };
  }
  const { error } = await admin
    .from("learner")
    .update(
      cohortId
        ? { peer_cohort_id: cohortId, peer_cohort_joined_at: new Date().toISOString() }
        : { peer_cohort_id: null, peer_cohort_joined_at: null },
    )
    .eq("id", learnerId);
  if (error) return { ok: false, message: `Couldn't update: ${error.message}` };
  await logAdmin(gate.ctx.learnerId, "move_learner_cohort", { targetType: "learner", targetId: learnerId, detail: { to: cohortId } });
  return { ok: true, message: cohortId ? "Moved to the cohort." : "Removed from their cohort." };
}
```

- [ ] **Step 4: Cohorts list page + create form**

`app/admin/cohorts/create-cohort-form.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { RequiredMark } from "@/components/ui/field";
import { createCohort } from "../cohort-actions";

export function CreateCohortForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const r = await createCohort(name);
    setBusy(false);
    setMsg({ kind: r.ok ? "ok" : "err", text: r.message });
    if (r.ok && r.id) router.push(`/admin/cohorts/${r.id}`);
  }

  return (
    <form onSubmit={submit} className="flex flex-wrap items-end gap-2 rounded-md border border-border bg-surface p-4">
      <div className="min-w-56 flex-1">
        <label htmlFor="cohort-name" className="text-sm font-semibold text-foreground">
          New cohort name
          <RequiredMark />
        </label>
        <input
          id="cohort-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={80}
          required
          aria-required
          placeholder="e.g. Alumni pilot · Jan 2027"
          className="mt-1 w-full rounded-md border border-border-strong bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-ring"
        />
      </div>
      <Button type="submit" variant="primary" size="sm" disabled={busy || !name.trim()}>
        {busy ? "Creating…" : "Create cohort"}
      </Button>
      {msg && <p className={msg.kind === "ok" ? "w-full text-xs text-muted" : "w-full text-xs text-danger"}>{msg.text}</p>}
    </form>
  );
}
```

`app/admin/cohorts/page.tsx`:

```tsx
import Link from "next/link";
import { requireAdmin } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";
import { listCohorts } from "@/lib/admin/cohorts";
import { adminTime as fmt } from "@/lib/admin/format";
import { CreateCohortForm } from "./create-cohort-form";

export default async function AdminCohorts() {
  const ctx = await requireAdmin();
  await logAdmin(ctx.learnerId, "view_cohorts");
  const cohorts = await listCohorts();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">Cohorts</h1>
        <p className="mt-1 text-sm text-muted">
          Each cohort has a join link. Members see their cohort first in suggestions and on Browse, and can invite
          classmates.
        </p>
      </div>

      <CreateCohortForm />

      <div className="overflow-x-auto rounded-md border border-border bg-surface">
        <table className="w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-subtle">
            <tr>
              <th className="px-4 py-2.5 font-medium">Cohort</th>
              <th className="px-4 py-2.5 font-medium">Link</th>
              <th className="px-4 py-2.5 font-medium">Members</th>
              <th className="px-4 py-2.5 font-medium">Mocks completed</th>
              <th className="px-4 py-2.5 font-medium">Emailed invites</th>
              <th className="px-4 py-2.5 font-medium">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {cohorts.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-subtle">
                  No cohorts yet.
                </td>
              </tr>
            ) : (
              cohorts.map((c) => (
                <tr key={c.id} className="hover:bg-surface-muted">
                  <td className="px-4 py-2.5">
                    <Link href={`/admin/cohorts/${c.id}`} className="font-medium text-foreground hover:underline">
                      {c.name}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 text-muted">{c.link_active ? "On" : "Off"}</td>
                  <td className="px-4 py-2.5 text-muted">{c.members}</td>
                  <td className="px-4 py-2.5 text-muted">{c.completedMocks}</td>
                  <td className="px-4 py-2.5 text-muted">{c.invitesSent}</td>
                  <td className="px-4 py-2.5 text-muted">{fmt(c.created_at)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Cohort page + link controls**

`app/admin/cohorts/[id]/cohort-link-controls.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { setCohortLink } from "../../cohort-actions";

export function CohortLinkControls({ cohortId, link, active }: { cohortId: string; link: string; active: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function run(action: "off" | "on" | "new") {
    if (action === "new" && !confirm("Make a new link? The current link (and everyone's personal links) will stop working.")) return;
    setBusy(true);
    setMsg(null);
    const r = await setCohortLink(cohortId, action);
    setBusy(false);
    setMsg({ kind: r.ok ? "ok" : "err", text: r.message });
    if (r.ok) router.refresh();
  }

  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-sm bg-surface-muted px-2 py-1.5 text-xs text-muted">{link}</code>
        <Button variant="secondary" size="sm" onClick={copy}>
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
      <p className="text-xs text-subtle">
        {active ? "On — anyone with the link can join." : "Off — the link shows “not active”."}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" disabled={busy} onClick={() => run(active ? "off" : "on")}>
          {active ? "Turn link off" : "Turn link on"}
        </Button>
        <Button variant="subtle" size="sm" disabled={busy} onClick={() => run("new")}>
          Make a new link
        </Button>
      </div>
      {msg && <p className={msg.kind === "ok" ? "text-xs text-muted" : "text-xs text-danger"}>{msg.text}</p>}
    </div>
  );
}
```

`app/admin/cohorts/[id]/page.tsx`:

```tsx
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/admin/guard";
import { logAdmin } from "@/lib/admin/audit";
import { getCohortDetail } from "@/lib/admin/cohorts";
import { adminTime as fmt } from "@/lib/admin/format";
import { appUrl, buildJoinUrl } from "@/lib/cohorts";
import { CohortLinkControls } from "./cohort-link-controls";

export default async function AdminCohortDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await requireAdmin();
  const d = await getCohortDetail(id);
  if (!d) notFound();
  // Lists members' names + emails — audit it like other identity views.
  await logAdmin(ctx.learnerId, "view_cohorts", { targetType: "peer_cohort", targetId: id, detail: { pii: true } });
  const link = buildJoinUrl(appUrl(), d.cohort.join_code);

  return (
    <div className="space-y-6">
      <Link href="/admin/cohorts" className="text-sm text-muted hover:text-foreground">
        ← Back to cohorts
      </Link>
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">{d.cohort.name}</h1>
        <p className="mt-1 text-sm text-muted">
          {d.cohort.members} members · {d.cohort.completedMocks} mocks completed · {d.cohort.invitesSent} emailed invites ·
          created {fmt(d.cohort.created_at)}
        </p>
      </div>

      <section className="rounded-md border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Join link</h2>
        <CohortLinkControls cohortId={id} link={link} active={d.cohort.link_active} />
      </section>

      <section className="overflow-x-auto rounded-md border border-border bg-surface">
        <h2 className="px-4 pt-4 text-sm font-semibold text-foreground">Members ({d.members.length})</h2>
        <table className="mt-2 w-full text-sm">
          <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-subtle">
            <tr>
              <th className="px-4 py-2.5 font-medium">Name</th>
              <th className="px-4 py-2.5 font-medium">Email</th>
              <th className="px-4 py-2.5 font-medium">Invited by</th>
              <th className="px-4 py-2.5 font-medium">Joined</th>
              <th className="px-4 py-2.5 font-medium">Mocks done</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {d.members.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-subtle">
                  No members yet — share the join link.
                </td>
              </tr>
            ) : (
              d.members.map((m) => (
                <tr key={m.id} className="hover:bg-surface-muted">
                  <td className="px-4 py-2.5">
                    <Link href={`/admin/learners/${m.id}`} className="font-medium text-foreground hover:underline">
                      {m.full_name ?? "—"}
                    </Link>
                  </td>
                  <td className="px-4 py-2.5 text-muted">{m.email ?? "—"}</td>
                  <td className="px-4 py-2.5 text-muted">{m.invited_by ?? "—"}</td>
                  <td className="px-4 py-2.5 text-muted">{m.joined_at ? fmt(m.joined_at) : "—"}</td>
                  <td className="px-4 py-2.5 text-muted">{m.mocks_done}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
```

- [ ] **Step 6: Learner page — cohort section + move/remove**

`app/admin/learners/[id]/learner-cohort-select.tsx`:

```tsx
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { moveLearnerCohort } from "../../cohort-actions";

export function LearnerCohortSelect({
  learnerId,
  current,
  options,
}: {
  learnerId: string;
  current: string | null;
  options: Array<{ id: string; name: string }>;
}) {
  const router = useRouter();
  const [value, setValue] = useState(current ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function save() {
    setBusy(true);
    setMsg(null);
    const r = await moveLearnerCohort(learnerId, value || null);
    setBusy(false);
    setMsg({ kind: r.ok ? "ok" : "err", text: r.message });
    if (r.ok) router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Cohort"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="h-9 rounded-md border border-border-strong bg-surface px-2 text-sm text-foreground outline-none focus:border-ring"
      >
        <option value="">No cohort</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      <Button variant="secondary" size="sm" disabled={busy || value === (current ?? "")} onClick={save}>
        {busy ? "Saving…" : "Save"}
      </Button>
      {msg && <span className={msg.kind === "ok" ? "text-xs text-muted" : "text-xs text-danger"}>{msg.text}</span>}
    </div>
  );
}
```

`app/admin/learners/[id]/page.tsx`:
- Add imports: `import { createAdminClient } from "@/lib/supabase/admin";`, `import { cohortOptions } from "@/lib/admin/cohorts";`, `import { LearnerCohortSelect } from "./learner-cohort-select";`.
- After `const rel = d.reliability as Record<string, unknown> | null;` add:
  ```ts
    const cohorts = await cohortOptions();
    const cohortName = cohorts.find((c) => c.id === L.peer_cohort_id)?.name ?? null;
    const inviterName = L.invited_by_learner_id
      ? ((
          await createAdminClient()
            .from("learner")
            .select("full_name")
            .eq("id", String(L.invited_by_learner_id))
            .maybeSingle()
        ).data?.full_name as string | null) ?? "—"
      : null;
  ```
- Directly before `      {/* Practice partner: pilot-partner flag + private partner checks about them */}` add:
  ```tsx
      <section className="rounded-md border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold text-foreground">Peer cohort</h2>
        <dl className="mt-3 divide-y divide-border text-sm">
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-subtle">Cohort</dt>
            <dd className="text-right text-foreground">{cohortName ?? "None"}</dd>
          </div>
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-subtle">Joined</dt>
            <dd className="text-right text-foreground">
              {L.peer_cohort_joined_at ? fmt(String(L.peer_cohort_joined_at)) : "—"}
            </dd>
          </div>
          <div className="flex justify-between gap-4 py-2">
            <dt className="text-subtle">Invited by</dt>
            <dd className="text-right text-foreground">{inviterName ?? "—"}</dd>
          </div>
        </dl>
        <div className="mt-3">
          <LearnerCohortSelect
            learnerId={id}
            current={(L.peer_cohort_id as string | null) ?? null}
            options={cohorts}
          />
        </div>
      </section>

  ```

- [ ] **Step 7: Directory — cohort filter + name**

`lib/admin/data.ts`:
- In `type DirectoryRow`, after `  auth_user_id: string | null; …` add `  peer_cohort_id: string | null;`.
- In `listLearners` options add `  cohortId?: string;` after `  pilotOnly?: boolean;`.
- In the select string, replace `pilot_partner, auth_user_id",` with `pilot_partner, auth_user_id, peer_cohort_id",`.
- After `  if (opts?.pilotOnly) query = query.eq("pilot_partner", true);` add `  if (opts?.cohortId) query = query.eq("peer_cohort_id", opts.cohortId);`.

`app/admin/learners/page.tsx`:
- Add `import { cohortOptions } from "@/lib/admin/cohorts";`.
- searchParams type: add `cohort?: string`; destructure `cohort`.
- Replace `const { rows, total, pageSize, pageCount } = await listLearners({ q, page, domain, pilotOnly });` with:
  ```ts
    const [{ rows, total, pageSize, pageCount }, cohorts] = await Promise.all([
      listLearners({ q, page, domain, pilotOnly, cohortId: cohort || undefined }),
      cohortOptions(),
    ]);
    const cohortName = new Map(cohorts.map((c) => [c.id, c.name]));
  ```
- In `pageHref`, after `...(pilotOnly ? { pilot: "1" } : {}),` add `...(cohort ? { cohort } : {}),`.
- In the filter form, after the domain `<select>` add:
  ```tsx
            <select
              name="cohort"
              defaultValue={cohort ?? ""}
              aria-label="Cohort"
              className="h-9 rounded-md border border-border-strong bg-surface px-2 text-sm text-foreground outline-none focus:border-ring"
            >
              <option value="">All cohorts</option>
              {cohorts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
  ```
- In the name cell, after the `joined` badge block add:
  ```tsx
                    {r.peer_cohort_id && (
                      <span className="ml-2 rounded-sm bg-primary-soft px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                        {cohortName.get(r.peer_cohort_id) ?? "cohort"}
                      </span>
                    )}
  ```

- [ ] **Step 8: Type-check, lint, build**

`npx tsc --noEmit -p .` → 0; `npx eslint app/admin lib/admin` → clean; build → compiled, routes include `/admin/cohorts` and `/admin/cohorts/[id]`.

- [ ] **Step 9: Commit (when asked)** — "Admin: cohorts tab, join-link controls, learner cohort, directory filter".

---

### Task 8: Help page, notes, rollout and live test

**Files:** Modify `app/help/page.tsx`, `CLAUDE.md`, `docs/superpowers/specs/2026-12-11-cohorts-and-invites-design.md` (naming note).

- [ ] **Step 1: Help FAQ** — in `app/help/page.tsx` `FAQ`, after the item `q: "What if a partner wasn't useful to practise with?"`, add:

```ts
  {
    q: "What's a cohort?",
    a: "A group IK invites together — for example an alumni batch. You join through a cohort's join link and you're in one cohort at a time. Suggestions show people in your request's role first: your cohort, then other members, then people from IK's list who haven't joined yet (marked “Hasn't joined yet”). Browse shows your cohort's requests first.",
  },
  {
    q: "How do I invite classmates?",
    a: "If you're in a cohort, use “Invite classmates” on Home or in Settings: copy your personal link, or email up to 10 people a day. Anyone who joins through it lands in your cohort.",
  },
```

- [ ] **Step 2: CLAUDE.md entry** — above `- Deferred in Phase 1: Quiz agent, consent + delete-my-data.` add a bullet summarising: 0030 column grants (learner profile columns + request detail columns only; reliability/profile none); 0031 `peer_cohort` / learner `peer_cohort_id`, `peer_cohort_joined_at`, `invited_by_learner_id` / `peer_cohort_invite` / `join_cohort()`; `/join/[code]` + `join_intent` cookie → Home → `/join/complete`; one cohort at a time (move prompt); Invite classmates (copy `?by=` link, ≤10 emails/24h, fixed `cohortInvite` template); suggestion order via `lib/matching/cohort-order.ts` (rank group = role match then own cohort → signed-in → imported; labels "Your cohort" / "Hasn't joined yet"); Browse cohort-first (`sortBoardCohortFirst`); admin Cohorts tab + learner cohort select + directory filter; rule checks in `scripts/checks/`.

- [ ] **Step 3: Full verification** — run both checks, `npx tsc --noEmit -p .`, `npx eslint app lib components`, and the build. All must pass.

- [ ] **Step 4: Rollout (production)**
  1. Confirm 0030 and 0031 are applied (Task 1 Step 4 and Task 2 Step 6 queries).
  2. User commits (when they ask) and pushes; wait for the deploy.
  3. With the user's OK, clear derived suggestion lists so they rebuild in the new order: `delete from public.request_suggestions_cache;` (`execute_sql`).

- [ ] **Step 5: Live test (two test accounts only)**
  1. Adil → Admin → Cohorts → create "Test cohort" → copy link.
  2. Chrome (b2c) signed in → open the link → "Join Test cohort" → Home shows the welcome notice and "Your cohort: Test cohort".
  3. Built-in pane (Adil) → open the link → Join → Home shows the cohort line.
  4. Create "Test cohort 2"; b2c opens its link → sees "Move to Test cohort 2" + "Stay in Test cohort" → choose Stay.
  5. Adil posts a Backend request → View suggestions → b2c shows "Your cohort" (and IK pilot partner badge), ordered above non-cohort backend people; some cards show "Hasn't joined yet".
  6. Adil → Home → Invite classmates → email invite to the b2c test address only → b2c inbox receives "… invited you to practise mock interviews" with the join link.
  7. Admin → Test cohort → Turn link off → opening the link shows "This join link isn't active".
  8. Admin cohort page lists both members with "Invited by" and counts; learner page shows Peer cohort; directory cohort filter works.
  9. Signed-out path: sign out in one browser, open the (re-enabled) link, sign in → lands on Home already in the cohort (cookie hand-off).
  10. Clean up: close the test request; keep or delete the test cohorts as the user prefers (ask).

- [ ] **Step 6: Commit (when asked)** — "Cohorts: Help FAQ + notes".
