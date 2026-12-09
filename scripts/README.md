# Operational scripts

These are **standalone** command-line tools, **not** part of the deployed app. They
are run by hand, and several use the Supabase **service-role** key (which bypasses
Row Level Security) — so only ever run them locally/server-side, pointed at the
**staging** project, never shipped to the browser.

## How to run

Node 20.6+ loads the env file for you via `--env-file`:

```bash
node --env-file=.env.local scripts/<name>.ts [flags]
```

- Use **`.env.local`** (staging) for everything here. Only deliberately point a
  script at production (`--env-file=.env.production.local`) when you truly intend to.
- Required env vars depend on the script (below). All `.env*` files are git-ignored.
- **Dry-run convention:** scripts that write learner data **default to a dry run**
  (parse + summarize, write nothing) and only mutate with **`--commit`**. The
  exceptions are noted per-script.

> The real onboarding CSV and generated report CSVs live under `scripts/import/`
> and are git-ignored (they contain PII). The dummy seed CSV lives under
> `scripts/seed-data/`.

---

## Data import & maintenance (staging)

### `scripts/import/import-onboarding.ts` — real onboarding-CSV importer
Populates the staging `learner` table from the real onboarding export at
`scripts/import/onboarding.csv`. Dedups by email (latest submission), normalizes
timezones to the four pilot zones and country to India/US, maps fields to the
schema, and **never imports** the sensitive bucket-(B) fields.
- **Dry-run by default** (prints a summary + writes a dropped-rows report CSV);
  **`--commit`** upserts by email (idempotent, batched).
- **Env:** `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (staging).

### `scripts/run-onboarding-agent.ts` — Onboarding agent (Agent 1) batch runner
Normalizes each learner's raw profile into the clean canonical fields matching uses
(seniority, canonical domains, specialties), writing back to the learner row.
- **Resumable / idempotent — this one WRITES by default** (it only processes
  learners not yet normalized): default + **`--limit N`** do the next N;
  **`--all`** does the whole remainder; **`--redo`** re-processes everyone (e.g.
  onto a new taxonomy). Prints token usage + estimated cost and the remaining count.
- **Imported (not-yet-signed-in) learners only.** Members are skipped: the app
  writes their summary itself when they save their profile (`lib/profile-summary.ts`)
  and keeps their own domain picks, which this runner would overwrite.
- **Env:** `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OPENAI_API_KEY`
  (staging; the OpenAI key stays local).

### `scripts/import/remove-dummies.ts` — staging dummy cleanup
Removes only the original ~60 seed/dummy learners (identified from the seed email
set in `scripts/seed-data/dummy_learners.csv`), always protecting the three real
accounts and never touching CSV-imported learners. Reuses the app's deletion unwind.
- **Dry-run by default** (lists exactly who would be removed + checks); **`--commit`**
  executes. Idempotent.
- **Env:** `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (staging).

### `scripts/import-learners.ts` — original dummy seed importer (legacy)
The first importer, used to seed the ~60 fabricated learners from
`scripts/seed-data/dummy_learners.csv` during early development. Idempotent
upsert-by-email. Superseded by `import/import-onboarding.ts` for real data; kept for
reference.
- **Env:** `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (staging).

### `scripts/normalize-timezones.ts` — one-time timezone fix (legacy)
One-time move of existing learners onto the four pilot timezones. Updates only the
timezone column; idempotent. Already run on staging.
- **Env:** `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (staging).

### `scripts/fix-country-from-timezone.ts` — one-time country fix (legacy)
One-time correction of stale `country` values by deriving country from the
normalized timezone. Updates only the country column; idempotent. Already run.
- **Env:** `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (staging).

---

## Diagnostics

### `scripts/run-matching.ts` — matching test harness (read-only)
Runs the matching engine for a request and prints the ranked results; **`--ai`**
adds the AI re-rank. **Read-only** (writes nothing).
- **Env:** `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (+ `OPENAI_API_KEY`
  for `--ai`).

---

## Production cutover (SQL, not a Node script)

### `scripts/cutover/production_schema_all.sql`
All migrations (`0001…NNNN`) concatenated in order for a **one-shot** application to
a fresh production Supabase project via the dashboard **SQL editor**. Enable
**pg_cron** (required) and **pg_net** first, then run the whole file once (it runs
in a transaction — all-or-nothing). The only data it writes is the idempotent
bootstrap admin; no dummy seed. Not re-runnable on a DB that already has the schema.
See the file's header comment for full prerequisites and verification queries.
