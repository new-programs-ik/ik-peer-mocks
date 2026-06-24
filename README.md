# IK Peer Mocks

An AI-assisted **peer-to-peer mock-interview platform** for Interview Kickstart (IK)
learners. Learners practise interviews with each other in low-stakes, 90-minute
sessions where **both people interview one another** (~45 minutes each). It is
separate from IK's paid expert mocks. Pilot size: ~50–100 active learners, with a
few thousand learner profiles imported from the onboarding form.

> **Full design detail lives in [`docs/IK_Peer_Mocks_Build_Brief.md`](docs/IK_Peer_Mocks_Build_Brief.md)** —
> that document is the single source of truth for the product, the five AI agents,
> the data model, and the constraints. This README is the practical "how to run and
> operate it" guide.

---

## What it does (high level)

- Learners sign in, confirm a pre-filled profile, and post **requests** to practise
  a given interview type, with 1–5 availability windows.
- A **matching engine** (deterministic rules + an AI re-ranker) suggests partners;
  learners can also browse an **Open Requests board** and "raise a hand".
- On mutual confirmation, a **Google Calendar event + Meet link** is created and
  confirmation/reminder **emails** are sent.
- After a session, each person leaves **feedback** (AI-polished, moderated), and a
  deterministic **reliability** score is maintained.
- An **admin panel** provides read-only monitoring plus intervention powers.

**Hybrid by design:** AI is used only for *judgment* (matching, feedback polish,
moderation, onboarding normalization). Anything needing a hard guarantee (auth,
email, calendar, slot locking, scoring) is plain deterministic code.

---

## Tech stack

| Layer | Choice |
|---|---|
| Frontend + API | Next.js (App Router, TypeScript) on **Vercel** |
| Database + Auth | **Supabase** (Postgres + Supabase Auth; Google sign-in + email magic link) |
| Scheduled jobs | Supabase **pg_cron** (reliability maintenance every 15 min); **pg_net** kept enabled |
| AI | **OpenAI** API (gpt-4o-mini) via a small `lib/ai` harness (JSON mode, schema-validated, retry, fallback) |
| Email | **Gmail API** (raw REST) on the IK mailbox |
| Calendar | **Google Calendar API** (events + Meet links) |
| Styling | Tailwind CSS v4 + a small in-repo design system (`components/ui`) |

High-level architecture: the Next.js app (server components + server actions)
talks to Supabase under the signed-in user's session (Row Level Security on by
default). Privileged work (matching, email, calendar, admin reads, the operational
scripts) uses the Supabase **service-role** key on the server only. AI prompts are
versioned files in `prompts/`. See the build brief for the entity model and the
five-agent design.

---

## Prerequisites

- **Node.js LTS** (Node 20.6+ — the scripts rely on `node --env-file`) and **git**.
- A **Supabase** project (staging and, separately, production).
- API access for **OpenAI**, **Gmail**, and **Google Calendar** (see the build
  brief, Section 3, for the OAuth setup that avoids the 7-day token expiry).

---

## Environment variables

Set these in `.env.local` for local/staging and in the **Vercel** project settings
for production. **Never commit real values** — only [`.env.example`](.env.example)
(names only) is committed. Server-only vars must **not** use the `NEXT_PUBLIC_`
prefix.

| Variable | Scope | What it's for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser + server | Supabase publishable/anon key (safe in the client) |
| `SUPABASE_SERVICE_ROLE_KEY` | **server only** | Service-role/secret key; bypasses RLS — used by server matching, admin reads, and the scripts |
| `OPENAI_API_KEY` | **server only** | OpenAI key for the AI agents (matching on Vercel; the agent scripts locally) |
| `GMAIL_CLIENT_ID` | **server only** | OAuth client id for the Gmail/Calendar "Mail" project |
| `GMAIL_CLIENT_SECRET` | **server only** | OAuth client secret |
| `GMAIL_REFRESH_TOKEN` | **server only** | Non-expiring refresh token (must include Calendar scope) |
| `GMAIL_SENDER` | **server only** | The "from" mailbox address |
| `APP_URL` | **server only** | Base URL used in email links (e.g. the Vercel URL) |
| `EMAIL_REDIRECT_TO` | optional | If set, redirects ALL outbound email here (test mode) |
| `CALENDAR_TEST_MODE` | optional | `redirect` \| `skip` \| unset — calendar invite test routing |

**Environment split (local / staging / production):**

- **Local + staging** share `.env.local`, pointed at the **staging** Supabase
  project. Build and test against staging only — never real production data.
- **Production** values are set in **Vercel** (server-side env vars). The
  `.env.production.local` file is a local convention for holding production values
  when you need to run a script against production deliberately; like all `.env*`
  files (except `.env.example`) it is git-ignored.
- `OPENAI_API_KEY` is required on Vercel for live matching; the agent **scripts**
  read it from your local env file only.

---

## Run locally

```bash
npm install
# create .env.local from the template, then fill in staging values:
cp .env.example .env.local
npm run dev          # http://localhost:3000
```

Other commands: `npm run build`, `npm start`, `npm run lint`.

---

## Deploy (Vercel)

- The repo is connected to Vercel; pushing to `main` deploys.
- Set every server-side variable above in **Vercel → Project → Settings →
  Environment Variables** (production scope). The two `NEXT_PUBLIC_` values are
  needed at build time too.
- Supabase Auth: enable Google + Email providers and add the production redirect
  URLs (`/auth/callback`); keep automatic identity linking on.

---

## Database & migrations

- SQL migrations live in [`supabase/migrations/`](supabase/migrations/), numbered
  `0001…NNNN`. They are applied **in order** via the Supabase dashboard **SQL
  editor** (this project is run through the dashboard, not the Supabase CLI).
- For a **fresh production project**, apply
  [`scripts/cutover/production_schema_all.sql`](scripts/cutover/production_schema_all.sql)
  — every migration concatenated in order for a one-shot run. Enable the `pg_cron`
  (required) and `pg_net` extensions **first**. See the script's header and the
  script docs for details. It is a one-shot cutover (not re-runnable on a DB that
  already has the schema).
- New migrations are added as the next-numbered file and applied to staging, then
  (at cutover/maintenance time) to production.

---

## Staging vs production

- Build, import, and test everything on the **staging** Supabase project first.
- **Production** is a separate Supabase project, created near launch and seeded by
  applying the cutover schema, then importing real learner data with the importer
  script. No dummy/seed data goes to production.

---

## Admin panel

- Lives under `/admin` (dashboard, learner directory, moderation log, disputes,
  admin management). It is **server-side gated**: a non-admin (or signed-out) user
  gets a 404 on any `/admin/*` route, and every admin action is recorded in an
  `admin_audit_log`.
- Admin status is the `learner.is_admin` flag. The **protected first admin** is
  **`new-programs@interviewkickstart.com`** — seeded by migration `0024` (and in
  the cutover script), so that account is admin the moment it signs in. The
  protected admin can't be removed or demoted, and the last remaining admin can't
  be revoked. Other admins are granted/revoked from `/admin/admins`.

---

## Safety (please read)

- **Never commit env files** (`.env.local`, `.env.production.local`, …) or the real
  **onboarding CSV** / its generated reports. They are git-ignored; keep it that
  way. Only `.env.example` (names, no values) is committed.
- **Secrets stay server-side.** The service-role key, OpenAI key, and Gmail
  credentials must never reach the browser (no `NEXT_PUBLIC_` prefix) and must
  never be committed. If a secret is ever exposed, **rotate it**.
- **Sensitive fields are deliberately excluded** everywhere: salary, US work
  authorization, gender, race, and veteran status are never imported, stored,
  passed to any AI agent, or shown — by design.
- **Use staging/dummy data for development.** Never test against real learner data.
- Row Level Security is on by default; a learner can only see their own data.

---

## Operational scripts

The standalone scripts in [`scripts/`](scripts/) (importer, onboarding-agent
runner, dummy removal, cutover schema, etc.) are documented in
[`scripts/README.md`](scripts/README.md). They are run by hand with `node
--env-file=…`, default to **dry-run** where they write data, and are **not** part
of the deployed app.
